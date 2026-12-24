
import { api, formData } from '../api.js';

export default function Login({ run, onLogin }) {
  const submit = e => {
    console.log('LOGIN BUTTON CLICKED');
    e.preventDefault();

    const data = formData(e);
    const action = e.nativeEvent.submitter.value;

    run(async () => {
      const result = await api(`/auth/${action}`, data);
 console.log('LOGIN RESPONSE:', result);

      sessionStorage.setItem('token', result.token);
      sessionStorage.setItem('role', result.user.role);
      sessionStorage.setItem('user', JSON.stringify(result.user));

      onLogin(result.user);
    });
  };

  return (
    <form className="box" onSubmit={submit}>
      <h2>Join the match</h2>

      <label>
        Name (new accounts)
        <input name="name" autoComplete="name" />
      </label>

      <label>
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
        />
      </label>

      <label>
        Password
        <input
          name="password"
          type="password"
          required
          minLength={6}
        />
      </label>

      <button type="submit" value="login">
        Log in
      </button>

      <button type="submit" value="signup">
        Sign up
      </button>
    </form>
  );
}
