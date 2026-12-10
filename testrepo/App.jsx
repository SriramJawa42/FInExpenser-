import { Component, useEffect, useState } from "react";
import { useAuth } from "./auth/AuthContext";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Insights from "./pages/Insights";
import Settings from "./pages/Settings";
import Tasks from "./pages/Tasks";
import Split from "./pages/Split";
import Hub from "./pages/Hub";
import Scan from "./pages/Scan";
import { Loan, Savings, Sip, TaxGst } from "./pages/Calculators";

const PAGES = { dashboard: Dashboard, insights: Insights, scan: Scan, settings: Settings, tasks: Tasks, split: Split, tax: TaxGst, sip: Sip, loan: Loan, savings: Savings, hub: Hub };

class Boundary extends Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div role="alert" className="card">
        <h2 className="font-bold">Something went wrong on this page.</h2>
        <p className="mt-1 text-sm text-dim">Your data is safe. Go back to the dashboard and try again.</p>
        <a className="btn mt-3 inline-block" href="#dashboard">Back to dashboard</a>
      </div>
    );
  }
}

function useHashPage() {
  const get = () => window.location.hash.replace("#", "") || "dashboard";
  const [page, setPage] = useState(get);
  useEffect(() => {
    const h = () => setPage(get());
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  return page;
}

export default function App() {
  const { ready, user } = useAuth();
  const hash = useHashPage();
  if (!ready) return <p className="p-8 text-dim">Loading…</p>;
  if (!user) return <Login />;
  let page = user.mustChange ? "settings" : hash;
  if (!PAGES[page]) page = "dashboard";
  const Page = PAGES[page];
  return <Layout page={page}><Boundary key={page}><Page key={user.id} /></Boundary></Layout>;
}
