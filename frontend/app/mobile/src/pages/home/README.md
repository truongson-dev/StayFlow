# Mobile home

Home screen: operational Home for staff, `ManagementDashboard` for Owner and managers.

## Public API

- `HomePage` (see `index.ts`).

## Rules

- Role alone never enables requests: App injects `reporting.dashboard.read` and navigation capabilities.
- Dashboard data comes from `@repo/entities/report`, the same queries and schemas as Console.
- Cash, debt and low-stock blocks come from `widgets/home-back-office`, gated by `finance.cash_entry.read`, `finance.debt.read` and `inventory.item.read`; external-PMS hotels keep no money in StayFlow, so Home omits the cash and debt block.
- Channels are reached from the center navigation icon, not from Home.
- Charts reuse `MobileBarChart` and `MobileDistribution` from `@di/ui`.
