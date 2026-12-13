import { Navigate } from "react-router-dom";

/**
 * Role-gated route for the Ami Creator / Review tools and agent administration.
 * The backend enforces the same rule; this keeps a user from landing on a page
 * where every request would fail.
 */
export default function RoleRoute({ children, roles }) {
  const token = localStorage.getItem("access_token");
  if (!token) return <Navigate to="/login" replace />;
  return roles.includes(localStorage.getItem("user_role")) ? children : <Navigate to="/" replace />;
}
