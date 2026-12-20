import { Navigate, useLocation } from "react-router-dom";
import { isAuthenticated, getCurrentUser, ROLE_HOME } from "../services/authService.js";

/**
 * Wrap any page that requires a signed-in user with this component.
 * Pass `roles` (an array of backend role names) to also restrict by role —
 * e.g. <ProtectedRoute roles={["Admin"]}><AdminDashboard /></ProtectedRoute>.
 *
 * Without this guard, an unauthenticated or wrong-role visit still rendered
 * the page, which then fired API calls that came back 401/403 and left the
 * page stuck on its "Loading…" state (see AdminReports before this fix).
 */
function ProtectedRoute({ roles, children }) {
  const location = useLocation();

  if (!isAuthenticated()) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  const user = getCurrentUser();
  if (roles && roles.length > 0 && !roles.includes(user?.role)) {
    // Signed in, but this account's role doesn't belong on this page —
    // send them to wherever their own role actually lands.
    return <Navigate to={ROLE_HOME[user?.role] || "/"} replace />;
  }

  return children;
}

export default ProtectedRoute;
