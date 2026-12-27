
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export async function api(path, body) {
  const token = sessionStorage.getItem('token');

  const res = await fetch(API_BASE + '/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` })
    },
    body: body && JSON.stringify(body)
  });

  let data;

  try {
    data = await res.json();
  } catch {
    throw new Error(`Server returned an invalid response (${res.status})`);
  }

  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }

  return data;
}

export const formData = e => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.target));
};

export const inningsBalls = balls => {
  const l = balls.at(-1);
  return l ? balls.filter(b => b.game === l.game && b.innings === l.innings) : [];
};

export const mark = b =>
  b.wicket ? 'W' : b.extra === 'wide' ? 'Wd' : b.extra ? 'Nb' : b.batRuns;

export const tone = b =>
  b.wicket ? 'out' : b.batRuns === 6 ? 'six' : b.batRuns === 4 ? 'four' : '';
