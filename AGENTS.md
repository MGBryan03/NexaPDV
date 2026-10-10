<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture decisions
- Sales, cancellations and stock changes go through Postgres functions (finalize_sale, cancel_sale, adjust_stock) so stock and totals stay atomic and server-validated.
- Signed-in pages live under src/routes/_authenticated (client-only gate) and query the database directly with RLS.
- Thermal receipt printing uses a hidden .receipt-print element plus @media print CSS in styles.css; window.print() shows only it.
