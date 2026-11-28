import { Loading } from './components/Loading';
import { lazy, Suspense } from 'react';
import { Navigate, Route, BrowserRouter, Routes } from 'react-router-dom';
import { RequireStaff } from './components/RequireStaff';
import { StaffLayout } from './components/StaffLayout';
import { Companies } from './pages/admin/Companies';
import { CongestionReports } from './pages/admin/CongestionReports';
import { HazardReports } from './pages/admin/HazardReports';
import { Moderation } from './pages/admin/Moderation';
import { Guide } from './pages/guide/Guide';
import { Drivers } from './pages/fleet/Drivers';
import { Costs } from './pages/fleet/Costs';
import { JobCosts } from './pages/fleet/JobCosts';
import { Outlook } from './pages/fleet/Outlook';
import { Fuel } from './pages/fleet/Fuel';
import { Jobs } from './pages/fleet/Jobs';
import { Places } from './pages/fleet/Places';
import { Maintenance } from './pages/fleet/Maintenance';
import { Checks } from './pages/fleet/Checks';
import { Tachograph } from './pages/fleet/Tachograph';
import { TachographHistory } from './pages/fleet/TachographHistory';
import { CheckResults } from './pages/fleet/CheckResults';
import { Defects } from './pages/fleet/Defects';
import { Reports } from './pages/fleet/Reports';
import { FleetOverview } from './pages/fleet/Overview';

import { VehicleProfiles } from './pages/fleet/VehicleProfiles';
import { BillingDetails } from './pages/admin/BillingDetails';
import { Finances } from './pages/admin/Finances';
import { Invoices } from './pages/admin/Invoices';
import { Plans } from './pages/admin/Plans';
import { InviteCodes } from './pages/admin/InviteCodes';
import { Feedback } from './pages/admin/Feedback';
import { Testers } from './pages/admin/Testers';
import { Announcements } from './pages/admin/Announcements';
import { Referrals } from './pages/admin/Referrals';
import { Sales } from './pages/admin/Sales';
import { AuditPack } from './pages/fleet/AuditPack';
import { Parking } from './pages/admin/Parking';
import { ReportedPlaces } from './pages/admin/ReportedPlaces';
import { AppUsage } from './pages/admin/AppUsage';
import { Activity } from './pages/staff/Activity';
import { Settings } from './pages/staff/Settings';
import { PlanAndInvoices } from './pages/staff/PlanAndInvoices';
import { ForgotPassword } from './pages/staff/ForgotPassword';
import { Join } from './pages/staff/Join';
import { StartTrial } from './pages/staff/StartTrial';
import { ResetPassword } from './pages/staff/ResetPassword';
import { StaffSignIn } from './pages/staff/StaffSignIn';
import { Users } from './pages/staff/Users';

// The live map pulls in MapLibre (a large library), so it loads only when that page is opened.
const LiveTrips = lazy(() =>
  import('./pages/fleet/LiveTrips').then((module) => ({ default: module.LiveTrips })),
);

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* One sign-in, for staff accounts (P2-M1.12c). The old driver sign-in's address sends
            anyone with a bookmark to it. */}
        <Route path="/staff/sign-in" element={<StaffSignIn />} />
        <Route path="/sign-in" element={<Navigate to="/staff/sign-in" replace />} />
        <Route path="/join" element={<Join />} />
        <Route path="/start-trial" element={<StartTrial />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<RequireStaff />}>
          <Route element={<StaffLayout />}>
            <Route index element={<Home />} />
            <Route path="/fleet" element={<FleetOverview />} />
            <Route path="/fleet/jobs" element={<Jobs />} />
            <Route
              path="/fleet/live-trips"
              element={
                <Suspense fallback={<Loading />}>
                  <LiveTrips />
                </Suspense>
              }
            />
            <Route path="/fleet/fuel" element={<Fuel />} />
            <Route path="/fleet/costs" element={<Costs />} />
            <Route path="/fleet/job-costs" element={<JobCosts />} />
            <Route path="/fleet/outlook" element={<Outlook />} />
            <Route path="/fleet/places" element={<Places />} />
            <Route path="/fleet/checks" element={<Checks />} />
            <Route path="/fleet/maintenance" element={<Maintenance />} />
            <Route path="/fleet/check-results" element={<CheckResults />} />
            <Route path="/fleet/defects" element={<Defects />} />
            <Route path="/fleet/audit-pack" element={<AuditPack />} />
            <Route path="/fleet/tachograph" element={<Tachograph />} />
            <Route path="/fleet/tachograph/:kind/:subjectId" element={<TachographHistory />} />
            <Route path="/fleet/reports" element={<Reports />} />
            <Route path="/fleet/drivers" element={<Drivers />} />
            <Route path="/fleet/vehicle-profiles" element={<VehicleProfiles />} />
            <Route path="/guide" element={<Guide />} />
            <Route path="/guide/:id" element={<Guide />} />
            <Route path="/staff" element={<Navigate to="/staff/users" replace />} />
            <Route path="/staff/users" element={<Users />} />
            <Route path="/staff/activity" element={<Activity />} />
            <Route path="/staff/settings" element={<Settings />} />
            <Route path="/staff/plan" element={<PlanAndInvoices />} />
            <Route path="/admin/companies" element={<Companies />} />
            <Route path="/admin/invite-codes" element={<InviteCodes />} />
            <Route path="/admin/testers" element={<Testers />} />
            <Route path="/admin/sales" element={<Sales />} />
            <Route path="/admin/announcements" element={<Announcements />} />
            <Route path="/admin/referrals" element={<Referrals />} />
            <Route path="/admin/feedback" element={<Feedback />} />
            <Route path="/admin/parking" element={<Parking />} />
            <Route path="/admin/reported-places" element={<ReportedPlaces />} />
            <Route path="/admin/usage" element={<AppUsage />} />
            <Route path="/admin/plans" element={<Plans />} />
            <Route path="/admin/invoices" element={<Invoices />} />
            <Route path="/admin/finances" element={<Finances />} />
            <Route path="/admin/billing" element={<BillingDetails />} />
            <Route path="/admin/moderation" element={<Moderation />} />
            <Route path="/admin/hazard-reports" element={<HazardReports />} />
            <Route path="/admin/congestion-reports" element={<CongestionReports />} />
            {/* P2-M2.8: the driver-accounts screen (assign one company) is gone — Drivers
                (fleet.driver_links) replaced it. Old bookmarks still land somewhere useful. */}
            <Route
              path="/admin/driver-accounts"
              element={<Navigate to="/fleet/drivers" replace />}
            />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

/** Where signing in lands: the Overview, for everyone. */
function Home() {
  return <Navigate to="/fleet" replace />;
}
