'use client';
/* Barrel re-export for the admin section — mirrors the export shape that legacy/admin.jsx +
   legacy/admin-sections.jsx used to hang off `window` via `Object.assign(window, {...})`.
   Actual implementations live in the sibling files, organized by ADMIN_NAV group:
   - AdminShared.jsx     shared primitives (AdmHead, Pager, usePager, Toggle, AdmSelect,
                          AdmDate, useHighlight) + ADMIN_NAV + ADMIN_ORDERS
   - AdminOverview.jsx    Dashboard, Analytics
   - AdminCatalog.jsx     Products, Inventory, Orders, Coupons & Promos
   - AdminPeople.jsx      Customers, Affiliates, Referrals
   - AdminDelivery.jsx    (implied: Delivery & Shipping)
   - AdminReturns.jsx     (implied: Returns & Refunds)
   - AdminElo.jsx         (implied: Elo AI)
   - AdminEngagement.jsx  Spin & Win, Videos
   - AdminSystem.jsx      Content (CMS), Roles & Access, Reports
   - AdminActivity.jsx    Activity log (no sidebar entry, still routable)
   Note: Kpi/BarChart/Donut/STATUS_CLS live in @/components/charts/Charts — import from there
   directly, they are intentionally not re-exported here. */

export { AdminOverview, AdminAnalytics } from './AdminOverview';
export { AdminProducts, AdminOrders, AdminCoupons, AdminInventory } from './AdminCatalog';
export { AdminDeals } from './AdminDeals';
export { AdminCategories } from './AdminCategories';
export { AdminDelivery } from './AdminDelivery';
export { AdminReturns } from './AdminReturns';
export { AdminElo } from './AdminElo';
export { AdminPricing } from './AdminPricing';
export { AdminCommissions } from './AdminCommissions';
export { AdminCustomers, AdminAffiliates, AdminReferrals } from './AdminPeople';
export { AdminStaff } from './AdminStaff';
export { AdminSpin, AdminVideos } from './AdminEngagement';
export { AdminCMS, AdminRoles, AdminReports } from './AdminSystem';
export { AdminSupport } from './AdminSupport';
export { AdminActivity } from './AdminActivity';
export { AdminMicrostores, AdminCelebrityStores } from './AdminStores';
export { AdminProcurement, AdminReviews } from './AdminCommerceOps';
export { AdminCareers, AdminQueues, AdminNotifications, AdminMailLogs, AdminSettings } from './AdminPlatformOps';

export { Toggle, AdmSelect, AdmDate, ADMIN_NAV, ADMIN_ORDERS } from './AdminShared';
