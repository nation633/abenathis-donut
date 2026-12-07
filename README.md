# Abenathis Donut

A Power BI custom visual that draws a donut of category shares, a large centered total, a configurable legend and optional detail labels. It is field-driven, so it works for request status or any similar category-and-count combination.

Default font is **Calibri**. Every text area (center value, center label, legend title, legend labels, legend values, detail labels and messages) has font family and size controls in the format pane. Each area can override the global font family, and can be set to bold or italic.

## Fields to bind

In the Visualizations pane, add **Abenathis Donut** and map:

- **Request Status** — a category column (status, stage, or any grouping)
- **Request Count** — a count or other numeric measure that respects report filters

Use a measure that returns the value for each category. The visual totals those values and calculates the percentages. Do not bind a pre-calculated percentage as the value field.

## Format pane

- **Text** — global font family (Calibri by default) and the size of messages.
- **Donut** — inner radius, rotation, slice gap, slice borders, sort order, and whether zero-value categories appear in the legend.
- **Legend** — show/hide, title, position (right, left, top, bottom or inside), font family/size, counts, percentages, display units and markers. When both the value and the percentage are on, they appear as one string, for example `42 (48%)` or `1.2K (48%)`.
- **Detail labels** — show/hide, contents, placement (outside, inside or toward the center), font family/size, decimal places and display units.
- **Center value** — show/hide, label text, font family/size, colours, display units, decimal places and an optional center background.
- **Data colours** — named status colours (In Progress, Completed, Testing, On Hold, Parking Lot, Overdue) and a colour for any other category.
- **Tooltips** — master toggle plus category, value and percent of total.

## Default category colours

- In Progress: `#009A44`
- Completed: `#006341`
- Testing: `#007E87`
- On Hold: `#6B1B7B`
- Parking Lot: `#9E9E9E`
- Overdue: `#D71920`
- Other categories: `#B7C9C1`

Matching is case-insensitive on the category label. Unrecognised labels use the “Other categories” colour.

## Build the `.pbiviz`

Requires Node.js.

```bash
npm install
npx pbiviz package
```

The packaged visual is created under `dist/`. Import it in Power BI Desktop with **Visualizations → … → Import a visual from a file**.

## Notes

- Empty, missing or all-zero data shows a message; the visual does not go blank.
- Click a slice or a legend row to cross-filter other visuals. Ctrl/Cmd-click for multi-select. Hover for a tooltip.
- A single category that is 100% of the total still draws a full ring.
- Font sizes below 10 are clamped to 10.
