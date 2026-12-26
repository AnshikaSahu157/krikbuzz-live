
import crypto from 'node:crypto';
import { pool } from './db.js';

const SECRET = process.env.SECRET;

if (!SECRET) {
  throw new Error('Set SECRET in .env');
}

export const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};

const hash = (
  password,
  salt = crypto.randomBytes(16).toString('hex')
) => `${salt}:${crypto.scryptSync(password, salt, 32).toString('hex')}`;

const sign = body =>
  crypto.createHmac('sha256', SECRET).update(body).digest('base64url');

const same = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a.length === b.length &&
  crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function findByEmail(email) {
  const result = await pool.query(
    'SELECT * FROM users WHERE email = $1',
    [email]
  );

  return result.rows[0] || null;
}

async function addUser(email, password, name, role) {
  const result = await pool.query(`
    INSERT INTO users (email, name, hash, role)
    VALUES ($1, $2, $3, $4)
    RETURNING *
  `, [email, name, hash(password), role]);

  return result.rows[0];
}

function session(user) {
  const body = Buffer.from(
    JSON.stringify({
      id: user.id,
      exp: Date.now() + 86400000
    })
  ).toString('base64url');

  const { id, email, name, role } = user;

  return {
    token: `${body}.${sign(body)}`,
    user: { id, email, name, role }
  };
}

export async function signup({ email, password, name }) {
  email = String(email || '').trim().toLowerCase();
  name = String(name || '').trim();

  if (
    !/^\S+@\S+\.\S+$/.test(email) ||
    !name ||
    typeof password !== 'string' ||
    password.length < 6
  ) {
    fail(400, 'Enter a name, a valid email and a password of 6+ characters');
  }

  if (await findByEmail(email)) {
    fail(409, 'Email already registered');
  }

  try {
    const user = await addUser(email, password, name, 'fan');
    return session(user);
  } catch (error) {
    if (error.code === '23505') {
      fail(409, 'Email already registered');
    }

    throw error;
  }
}

export async function login({ email, password }) {
  const user = await findByEmail(
    String(email || '').trim().toLowerCase()
  );

  if (
    !user ||
    !same(
      hash(String(password), user.hash.split(':')[0]),
      user.hash
    )
  ) {
    fail(401, 'Wrong email or password');
  }

  return session(user);
}

export async function requireUser(req, role) {
  const header = req.headers.authorization || '';
  const [body, signature] = header.replace(/^Bearer\s+/i, '').split('.');

  if (!body || !signature || !same(signature, sign(body))) {
    fail(401, 'Log in first');
  }

  let data;

  try {
    data = JSON.parse(
      Buffer.from(body, 'base64url').toString()
    );
  } catch {
    fail(401, 'Log in first');
  }

  const result = await pool.query(
    'SELECT * FROM users WHERE id = $1',
    [data.id]
  );

  const user = result.rows[0];

  if (!user || !data.exp || data.exp <= Date.now()) {
    fail(401, 'Session expired');
  }

  if (role && user.role !== role) {
    fail(403, 'Not allowed');
  }

  return user;
}

export async function initAuth() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return;

  const email = ADMIN_EMAIL.trim().toLowerCase();

  if (!(await findByEmail(email))) {
    await addUser(email, ADMIN_PASSWORD, 'Admin', 'admin');
    console.log('Admin account initialized.');
  }
}
