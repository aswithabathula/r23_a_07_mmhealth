import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { IconRefresh } from "../components/Icons";

export function UsersPage({ token, currentUsername }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("doctor");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");

  const [togglingId, setTogglingId] = useState(null);
  const [toggleError, setToggleError] = useState("");

  const loadUsers = useCallback(() => {
    setLoading(true);
    setError("");
    api
      .listUsers(token)
      .then(setUsers)
      .catch((err) => setError(err.message || "Could not load users."))
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleCreateUser(e) {
    e.preventDefault();
    setCreateError("");
    setCreateSuccess("");
    if (!newUsername.trim()) {
      setCreateError("Please enter a user name.");
      return;
    }
    if (newPassword.length < 8) {
      setCreateError("Password must have at least 8 characters.");
      return;
    }

    setCreating(true);
    try {
      const updated = await api.createUser(
        { username: newUsername.trim(), password: newPassword, role: newRole },
        token
      );
      setUsers(updated);
      setCreateSuccess(`Created ${newRole} account "${newUsername.trim()}".`);
      setNewUsername("");
      setNewPassword("");
      setNewRole("doctor");
    } catch (err) {
      setCreateError(err.message || "Could not create user.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(user, nextActive) {
    setToggleError("");
    setTogglingId(user.user_id);
    try {
      const updated = await api.setUserActive(user.user_id, nextActive, token);
      setUsers(updated);
    } catch (err) {
      setToggleError(err.message || "Could not update user status.");
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <section className="page-section stack-lg">
      <div className="page-header">
        <div>
          <h2>Users</h2>
          <p className="page-subtitle">
            Manage clinician and administrator accounts.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={loadUsers}
          disabled={loading}
        >
          <IconRefresh size={15} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {toggleError && (
        <div className="alert alert-error" role="alert">
          {toggleError}
        </div>
      )}

      <div className="card stack-md">
        <h3>Accounts</h3>
        {loading ? (
          <div className="loading-panel">
            <span className="spinner" />
            <span>Loading users…</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>User name</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th className="align-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.username === currentUsername;
                  const isActive = Boolean(u.active);
                  return (
                    <tr key={u.user_id}>
                      <td>{u.user_id}</td>
                      <td>
                        <strong>{u.username}</strong>
                        {isSelf && <span className="you-tag">you</span>}
                      </td>
                      <td>
                        <span className={`role-badge role-${u.role}`}>
                          {u.role}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`status-pill status-${
                            isActive ? "ok" : "disabled"
                          }`}
                        >
                          {isActive ? "active" : "disabled"}
                        </span>
                      </td>
                      <td className="align-right">
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            isActive ? "btn-ghost danger-text" : "btn-secondary"
                          }`}
                          disabled={togglingId === u.user_id || (isSelf && isActive)}
                          title={
                            isSelf && isActive
                              ? "You cannot disable your own account"
                              : ""
                          }
                          onClick={() => handleToggleActive(u, !isActive)}
                        >
                          {togglingId === u.user_id
                            ? "Updating…"
                            : isActive
                            ? "Disable"
                            : "Enable"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card stack-md form-card-narrow">
        <h3>Add user</h3>
        {createError && (
          <div className="alert alert-error" role="alert">
            {createError}
          </div>
        )}
        {createSuccess && (
          <div className="alert alert-success" role="status">
            {createSuccess}
          </div>
        )}

        <form onSubmit={handleCreateUser} className="stack-md">
          <div className="form-row-2">
            <div className="field">
              <label htmlFor="new-username">User name</label>
              <input
                id="new-username"
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="e.g. dr_patel"
                autoComplete="off"
              />
            </div>

            <div className="field">
              <label htmlFor="new-role">Role</label>
              <select
                id="new-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
              >
                <option value="doctor">doctor</option>
                <option value="admin">admin</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="new-password">Password (8+ characters)</label>
            <input
              id="new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              autoComplete="new-password"
            />
          </div>

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? "Creating…" : "Create"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
