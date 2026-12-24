import crypto from 'node:crypto';
import { db } from './db.js';

const SECRET = process.env.SECRET;
if (!SECRET) throw new Error('Set SECRET in .env');

export const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

const hash = (password, salt = crypto.randomBytes(16).toString('hex')) =>
  `${salt}:${crypto.scryptSync(password, salt, 32).toString('hex')}`;
const sign = body => crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const findByEmail = email => db.prepare('SELECT * FROM users WHERE email=?').get(email);
const addUser = (email, password, name, role) =>
  db.prepare('INSERT INTO users(email,name,hash,role) VALUES(?,?,?,?)').run(email, name, hash(password), role);

function session(user) {
  const body = Buffer.from(JSON.stringify({ id: user.id, exp: Date.now() + 86400000 })).toString('base64url');
  const { id, email, name, role } = user;
  return { token: `${body}.${sign(body)}`, user: { id, email, name, role } };
}

export function signup({ email, password, name }) {
  email = String(email || '').trim().toLowerCase();
  name = String(name || '').trim();
  if (!/^\S+@\S+\.\S+$/.test(email) || !name || typeof password !== 'string' || password.length < 6)
    fail(400, 'Enter a name, a valid email and a password of 6+ characters');
  if (findByEmail(email)) fail(409, 'Email already registered');
  addUser(email, password, name, 'fan'); // signup can never create an admin
  return session(findByEmail(email));
}

export function login({ email, password }) {
  const user = findByEmail(String(email || '').trim().toLowerCase());
  if (!user || !same(hash(String(password), user.hash.split(':')[0]), user.hash))
    fail(401, 'Wrong email or password');
  return session(user);
}

export function requireUser(req, role) {
  const [body, signature] = (req.headers.authorization || '').replace('Bearer ', '').split('.');
  if (!signature || !same(signature, sign(body))) fail(401, 'Log in first');
  const data = JSON.parse(Buffer.from(body, 'base64url'));
  const user = data.exp > Date.now() && db.prepare('SELECT * FROM users WHERE id=?').get(data.id);
  if (!user) fail(401, 'Session expired');
  if (role && user.role !== role) fail(403, 'Not allowed');
  return user;
}

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (ADMIN_EMAIL && ADMIN_PASSWORD && !findByEmail(ADMIN_EMAIL.toLowerCase()))
  addUser(ADMIN_EMAIL.toLowerCase(), ADMIN_PASSWORD, 'Admin', 'admin');