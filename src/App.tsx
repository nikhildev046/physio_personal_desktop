import { HashRouter, Routes, Route, NavLink, Outlet } from "react-router-dom";
import { Icon } from "./ui/components";
import appIcon from "./assets/app-icon.png";
import Dashboard from "./screens/Dashboard";
import Patients from "./screens/Patients";
import PatientForm from "./screens/PatientForm";
import PatientProfile from "./screens/PatientProfile";
import SessionForm from "./screens/SessionForm";
import Calendar from "./screens/Calendar";
import Payments from "./screens/Payments";
import Settings from "./screens/Settings";

const NAV = [
  { to: "/", icon: "dashboard", label: "Dashboard" },
  { to: "/patients", icon: "patients", label: "Patients" },
  { to: "/calendar", icon: "calendar", label: "Calendar" },
  { to: "/payments", icon: "payments", label: "Payments" },
  { to: "/settings", icon: "settings", label: "Settings" },
];

function Sidebar() {
  return (
    <aside className="w-60 shrink-0 bg-surface border-r border-border2 flex flex-col p-4">
      <div className="flex items-center gap-2.5 px-2 mb-7">
        <img src={appIcon} alt="PhysioApp" className="w-9 h-9 rounded-xl" />
        <span className="font-extrabold text-ink text-[17px]">PhysioApp</span>
      </div>
      <nav className="flex flex-col gap-1">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === "/"}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl font-semibold text-sm transition ${
                isActive ? "bg-brand/15 text-brand" : "text-dim hover:bg-surfacealt hover:text-ink"}`}>
            {({ isActive }) => (<><Icon name={n.icon} filled={isActive} /><span>{n.label}</span></>)}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto text-xs text-faint px-2">Desktop edition · v0.1</div>
    </aside>
  );
}

function Shell() {
  return (
    <div className="flex h-screen bg-bg">
      <Sidebar />
      <main className="flex-1 overflow-y-auto"><Outlet /></main>
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/patients" element={<Patients />} />
          <Route path="/patients/new" element={<PatientForm />} />
          <Route path="/patients/:id" element={<PatientProfile />} />
          <Route path="/patients/:id/edit" element={<PatientForm />} />
          <Route path="/patients/:id/session/new" element={<SessionForm />} />
          <Route path="/session/:sid" element={<SessionForm />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/payments" element={<Payments />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
