/*
 *  Abenathis Donut
 *  Status donut with a centered total, configurable legend, detail labels,
 *  tooltips and cross-filtering. Plain SVG (no HTML string injection).
 */
"use strict";

import "./../style/visual.less";
import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import { VisualSettings, FontSpec, fontSpec, colorValue, dropdownValue, MIN_FONT, DEFAULT_FONT } from "./settings";

import IVisual = powerbi.extensibility.visual.IVisual;
import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import ISelectionId = powerbi.visuals.ISelectionId;
import ITooltipService = powerbi.extensibility.ITooltipService;
import VisualTooltipDataItem = powerbi.extensibility.VisualTooltipDataItem;
import DataView = powerbi.DataView;
import DataViewCategoryColumn = powerbi.DataViewCategoryColumn;
import DataViewValueColumn = powerbi.DataViewValueColumn;

const SVG_NS = "http://www.w3.org/2000/svg";

interface Slice {
    label: string;
    value: number;
    color: string;
    identity: ISelectionId | null;
    index: number;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: { [key: string]: string | number } = {}): SVGElementTagNameMap[K] {
    const el = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(k => el.setAttribute(k, String(attrs[k])));
    return el;
}

function textEl(x: number, y: number, text: string, font: FontSpec, fill: string, anchor = "start"): SVGTextElement {
    const t = svgEl("text", {
        x, y, fill, "text-anchor": anchor,
        "font-family": font.family,
        "font-size": font.size,
        "font-weight": font.bold ? "700" : "400",
        "font-style": font.italic ? "italic" : "normal"
    });
    t.textContent = text;
    return t;
}

function polar(cx: number, cy: number, r: number, angle: number): [number, number] {
    const a = (angle - 90) * Math.PI / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function arcPath(cx: number, cy: number, outer: number, inner: number, start: number, end: number): string {
    const p1 = polar(cx, cy, outer, end);
    const p2 = polar(cx, cy, outer, start);
    const p3 = polar(cx, cy, inner, start);
    const p4 = polar(cx, cy, inner, end);
    const large = end - start > 180 ? 1 : 0;
    return [
        `M ${p1[0]} ${p1[1]}`,
        `A ${outer} ${outer} 0 ${large} 0 ${p2[0]} ${p2[1]}`,
        `L ${p3[0]} ${p3[1]}`,
        `A ${inner} ${inner} 0 ${large} 1 ${p4[0]} ${p4[1]}`,
        "Z"
    ].join(" ");
}

function ringPath(cx: number, cy: number, outer: number, inner: number): string {
    return [
        `M ${cx} ${cy - outer}`,
        `A ${outer} ${outer} 0 1 1 ${cx} ${cy + outer}`,
        `A ${outer} ${outer} 0 1 1 ${cx} ${cy - outer}`,
        `M ${cx} ${cy - inner}`,
        `A ${inner} ${inner} 0 1 0 ${cx} ${cy + inner}`,
        `A ${inner} ${inner} 0 1 0 ${cx} ${cy - inner}`,
        "Z"
    ].join(" ");
}

function isFiniteNumber(n: number): boolean {
    return typeof n === "number" && isFinite(n);
}

function estimateWidth(text: string, font: FontSpec): number {
    return Math.max(0, (text || "").length) * font.size * 0.56;
}

export class Visual implements IVisual {
    private host: IVisualHost;
    private selectionManager: ISelectionManager;
    private tooltipService: ITooltipService;
    private formattingSettingsService: FormattingSettingsService;
    private root: HTMLElement;
    private svg: SVGSVGElement;
    private settings: VisualSettings = new VisualSettings();
    private slices: Slice[] = [];
    private total = 0;
    private measureCtx: CanvasRenderingContext2D | null = null;

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.selectionManager = this.host.createSelectionManager();
        this.tooltipService = this.host.tooltipService;
        this.formattingSettingsService = new FormattingSettingsService();
        this.root = options.element;
        this.root.classList.add("visual");
        this.svg = svgEl("svg", { width: "100%", height: "100%", role: "img" });
        this.root.appendChild(this.svg);
        this.root.addEventListener("click", (e: MouseEvent) => {
            if (e.target === this.svg || e.target === this.root) {
                this.selectionManager.clear().then(() => this.applySelection());
            }
        });
        this.root.addEventListener("contextmenu", (e: MouseEvent) => {
            this.selectionManager.showContextMenu({}, { x: e.clientX, y: e.clientY });
            e.preventDefault();
        });
        this.selectionManager.registerOnSelectCallback(() => this.applySelection());
    }

    public update(options: VisualUpdateOptions): void {
        const events = this.host.eventService;
        if (events) {
            events.renderingStarted(options);
        }
        try {
            const viewport = options.viewport || { width: 0, height: 0 };
            const w = Math.max(0, viewport.width || 0);
            const h = Math.max(0, viewport.height || 0);
            this.svg.setAttribute("width", String(w));
            this.svg.setAttribute("height", String(h));
            this.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
            while (this.svg.firstChild) {
                this.svg.removeChild(this.svg.firstChild);
            }
            const dataView: DataView | undefined = options.dataViews && options.dataViews[0];
            try {
                this.settings = this.formattingSettingsService.populateFormattingSettingsModel(VisualSettings, dataView);
            } catch {
                this.settings = new VisualSettings();
            }
            this.render(dataView, w, h);
            if (events) {
                events.renderingFinished(options);
            }
        } catch (e) {
            if (events) {
                events.renderingFailed(options, String(e));
            }
            const viewport = options.viewport || { width: 0, height: 0 };
            this.message(viewport.width || 0, viewport.height || 0, "The visual could not render");
        }
    }

    public getFormattingModel(): powerbi.visuals.FormattingModel {
        return this.formattingSettingsService.buildFormattingModel(this.settings);
    }

    private render(dataView: DataView | undefined, w: number, h: number): void {
        const catCol = dataView && dataView.categorical && dataView.categorical.categories && dataView.categorical.categories[0];
        const valCol = dataView && dataView.categorical && dataView.categorical.values && dataView.categorical.values[0];
        if (!catCol || !valCol) {
            this.message(w, h, "Add Request Status and Request Count fields");
            return;
        }
        this.slices = this.readSlices(catCol, valCol);
        this.total = this.slices.reduce((s, d) => s + d.value, 0);
        if (!this.slices.length || !isFiniteNumber(this.total) || this.total <= 0) {
            this.message(w, h, "No requests to display");
            return;
        }
        this.draw(w, h);
    }

    private readSlices(cat: DataViewCategoryColumn, val: DataViewValueColumn): Slice[] {
        const showZero = !!(this.settings.donut.showZero && this.settings.donut.showZero.value);
        const slices: Slice[] = [];
        const n = Math.min(cat.values ? cat.values.length : 0, val.values ? val.values.length : 0);
        for (let i = 0; i < n; i++) {
            const raw = Number(val.values[i]);
            const value = isFiniteNumber(raw) ? raw : 0;
            if (!showZero && value <= 0) {
                continue;
            }
            if (showZero && !isFiniteNumber(raw) && raw !== 0) {
                continue;
            }
            const rawLabel = cat.values[i];
            const label = rawLabel === null || rawLabel === undefined || String(rawLabel).trim() === "" ? "(Blank)" : String(rawLabel);
            let identity: ISelectionId | null = null;
            try {
                if (cat.identity && cat.identity[i] !== undefined) {
                    identity = this.host.createSelectionIdBuilder().withCategory(cat, i).createSelectionId();
                }
            } catch {
                identity = null;
            }
            slices.push({ label, value: isFiniteNumber(raw) ? raw : 0, color: this.colorFor(label), identity, index: i });
        }
        const sort = dropdownValue(this.settings.donut.sortBy, "Data");
        if (sort === "ValueDesc") slices.sort((a, b) => b.value - a.value);
        if (sort === "ValueAsc") slices.sort((a, b) => a.value - b.value);
        if (sort === "CategoryAsc") slices.sort((a, b) => a.label.localeCompare(b.label));
        if (sort === "CategoryDesc") slices.sort((a, b) => b.label.localeCompare(a.label));
        return slices;
    }

    private draw(w: number, h: number): void {
        const legendOn = !!(this.settings.legend.show && this.settings.legend.show.value);
        const pos = dropdownValue(this.settings.legend.position, "Right");
        const horizontal = pos === "Top" || pos === "Bottom";
        const legendSize = legendOn
            ? (horizontal ? this.horizontalLegendHeight(w, h) : this.verticalLegendWidth(w))
            : 0;
        const chartX = pos === "Left" ? legendSize : 0;
        const chartY = pos === "Top" ? legendSize : 0;
        const chartW = w - (legendOn && !horizontal ? legendSize : 0);
        const chartH = h - (legendOn && horizontal ? legendSize : 0);
        const diameter = Math.max(30, Math.min(chartW - 16, chartH - 16));
        const cx = chartX + chartW / 2;
        const cy = chartY + chartH / 2;
        const outer = diameter / 2;
        const innerPct = Math.max(0, Math.min(90, Number(this.settings.donut.innerRadius.value) || 0));
        const inner = outer * (innerPct / 100);
        if (![cx, cy, outer, inner].every(isFiniteNumber) || outer <= 0) {
            this.message(w, h, "The visual could not render");
            return;
        }

        const g = svgEl("g", { class: "ad-donut" });
        this.svg.appendChild(g);

        const rotation = Number(this.settings.donut.rotation.value) || 0;
        const gap = Math.max(0, Number(this.settings.donut.sliceSpacing.value) || 0);
        let angle = rotation;
        this.slices.forEach(slice => {
            if (slice.value <= 0 || this.total <= 0) {
                return;
            }
            const sweep = slice.value / this.total * 360;
            const inset = Math.min(gap / 2, sweep / 3);
            const start = angle + inset;
            const end = angle + sweep - inset;
            if (end > start && isFiniteNumber(start) && isFiniteNumber(end)) {
                this.appendSlice(g, slice, cx, cy, outer, inner, start, end);
            }
            angle += sweep;
        });

        if (this.settings.center.show.value) {
            this.drawCenter(cx, cy, inner);
        }
        if (this.settings.labels.show.value) {
            this.drawLabels(cx, cy, outer, inner, rotation);
        }
        if (legendOn) {
            this.drawLegend(w, h, pos, legendSize);
        }
        this.applySelection();
    }

    private appendSlice(g: SVGGElement, slice: Slice, cx: number, cy: number, outer: number, inner: number, start: number, end: number): void {
        const span = end - start;
        const d = span >= 359.9 ? ringPath(cx, cy, outer, inner) : arcPath(cx, cy, outer, inner, start, end);
        if (!d || /NaN|Infinity|undefined/.test(d)) {
            return;
        }
        const showBorder = !!(this.settings.donut.showBorder && this.settings.donut.showBorder.value);
        const attrs: { [key: string]: string | number } = {
            d,
            fill: slice.color,
            stroke: showBorder ? colorValue(this.settings.donut.borderColor, "#FFFFFF") : "none",
            "stroke-width": showBorder ? (Number(this.settings.donut.borderWidth.value) || 0) : 0,
            class: "ad-slice",
            "data-index": slice.index
        };
        if (span >= 359.9) {
            attrs["fill-rule"] = "evenodd";
        }
        const path = svgEl("path", attrs);
        g.appendChild(path);
        this.bindSlice(path, slice);
    }

    private drawCenter(cx: number, cy: number, inner: number): void {
        if (this.settings.center.showBackground.value) {
            this.svg.appendChild(svgEl("circle", {
                cx, cy, r: Math.max(0, inner * 0.94),
                fill: colorValue(this.settings.center.backgroundColor, "#FFFFFF"),
                class: "ad-center-bg"
            }));
        }
        const valueFont = this.font("centerValue");
        const labelFont = this.font("centerLabel");
        const maxTotal = Math.max(MIN_FONT, Math.floor(inner * 0.9));
        if (valueFont.size > maxTotal) {
            valueFont.size = maxTotal;
        }
        const units = dropdownValue(this.settings.center.displayUnits, "None");
        const decimals = Math.max(0, Math.min(4, Number(this.settings.center.decimals.value) || 0));
        const valueText = this.display(this.total, units, decimals);
        const label = String(this.settings.center.label.value || "");
        this.svg.appendChild(textEl(
            cx, cy + labelFont.size * 0.25, valueText, valueFont,
            colorValue(this.settings.center.valueColor, "#111111"), "middle"
        ));
        if (label) {
            this.svg.appendChild(textEl(
                cx, cy + valueFont.size * 0.72, label, labelFont,
                colorValue(this.settings.center.labelColor, "#666666"), "middle"
            ));
        }
    }

    private drawLabels(cx: number, cy: number, outer: number, inner: number, rotation: number): void {
        const font = this.font("detail");
        const fill = colorValue(this.settings.labels.color, "#333333");
        const pos = dropdownValue(this.settings.labels.position, "Outside");
        const contents = dropdownValue(this.settings.labels.contents, "CategoryPercent");
        const units = dropdownValue(this.settings.labels.displayUnits, "None");
        const decimals = Math.max(0, Math.min(4, Number(this.settings.labels.decimals.value) || 0));
        let angle = rotation;
        this.slices.forEach(slice => {
            if (slice.value <= 0 || this.total <= 0) {
                angle += 0;
                return;
            }
            const sweep = slice.value / this.total * 360;
            const mid = angle + sweep / 2;
            const radius = pos === "Inside" ? (outer + inner) / 2 : pos === "Center" ? inner * 0.55 : outer + 14;
            const p = polar(cx, cy, radius, mid);
            if (!isFiniteNumber(p[0]) || !isFiniteNumber(p[1])) {
                angle += sweep;
                return;
            }
            const val = this.display(slice.value, units, decimals);
            const pct = this.percentText(slice.value, decimals);
            const both = this.valuePercentText(slice.value, true, true, units, decimals, decimals);
            let s = "";
            switch (contents) {
                case "Category": s = slice.label; break;
                case "Value": s = val; break;
                case "Percent": s = pct; break;
                case "CategoryValue": s = `${slice.label}: ${val}`; break;
                case "All": s = `${slice.label} ${both}`; break;
                default: s = `${slice.label} (${pct})`;
            }
            this.svg.appendChild(textEl(p[0], p[1], s, font, fill, "middle"));
            angle += sweep;
        });
    }

    private drawLegend(w: number, h: number, pos: string, size: number): void {
        const horizontal = pos === "Top" || pos === "Bottom";
        const inside = pos === "Inside";
        const labelFont = this.font("legendLabel");
        const valueFont = this.font("legendValue");
        const titleFont = this.font("legendTitle");
        const labelFill = colorValue(this.settings.legend.fontColor, "#202020");
        let rowH = Math.max(18, Math.min(30, (h - 12) / Math.max(this.slices.length, 1)));
        if (horizontal) {
            const titleOn = !!(this.settings.legend.showTitle.value && this.settings.legend.titleText.value);
            let y0 = pos === "Top" ? 8 : h - size + 8;
            if (titleOn) {
                this.svg.appendChild(textEl(8, y0 + titleFont.size, String(this.settings.legend.titleText.value), titleFont, labelFill));
                y0 += titleFont.size + 6;
            }
            const rowH = Math.max(18, labelFont.size + 10);
            let x = 8;
            let y = y0;
            this.slices.forEach(d => {
                const itemW = this.legendItemWidth(d, labelFont, valueFont);
                if (x + itemW > w - 8 && x > 8) {
                    x = 8;
                    y += rowH;
                }
                this.legendItem(d, x, y, itemW, labelFont, valueFont, labelFill, true);
                x += itemW;
            });
            return;
        }
        let x: number;
        let y: number;
        if (inside) {
            x = Math.max(8, w * 0.55);
            y = 8;
        } else {
            x = pos === "Left" ? 8 : w - size + 8;
            y = Math.max(8, (h - this.slices.length * rowH) / 2);
        }
        if (this.settings.legend.showTitle.value && this.settings.legend.titleText.value) {
            this.svg.appendChild(textEl(x, y + titleFont.size, String(this.settings.legend.titleText.value), titleFont, labelFill));
            y += titleFont.size + 8;
        }
        this.slices.forEach((d, i) => this.legendItem(d, x, y + i * rowH, size - 14, labelFont, valueFont, labelFill));
    }

    private legendUnits(): string {
        return dropdownValue(this.settings.legend.displayUnits, "None");
    }

    private legendDecimals(): number {
        return Math.max(0, Math.min(4, Number(this.settings.legend.decimals.value) || 0));
    }

    private percentText(value: number, decimals: number): string {
        if (!isFiniteNumber(this.total) || this.total <= 0) {
            return "–";
        }
        const pct = value / this.total * 100;
        if (!isFiniteNumber(pct)) {
            return "–";
        }
        const d = Math.max(0, Math.min(4, decimals || 0));
        return pct.toFixed(d) + "%";
    }

    /** Value and percent as one string. Brackets only when both are shown, e.g. "42 (48%)" or "1.2K (48%)". */
    private valuePercentText(value: number, showValue: boolean, showPercent: boolean, units: string, valueDecimals: number, percentDecimals = 0): string {
        const v = showValue ? this.display(value, units, valueDecimals) : "";
        const p = showPercent ? this.percentText(value, percentDecimals) : "";
        if (v && p) {
            return `${v} (${p})`;
        }
        return v || p;
    }

    private legendValueText(slice: Slice): string {
        return this.valuePercentText(
            slice.value,
            !!this.settings.legend.showCount.value,
            !!this.settings.legend.showPercent.value,
            this.legendUnits(),
            this.legendDecimals(),
            0
        );
    }

    private legendItemWidth(slice: Slice, labelFont: FontSpec, valueFont: FontSpec): number {
        const right = this.legendValueText(slice);
        const marker = this.settings.legend.showMarkers.value ? 18 : 0;
        return marker + this.textWidth(slice.label, labelFont) + (right ? 8 + this.textWidth(right, valueFont) : 0) + 16;
    }

    private verticalLegendWidth(w: number): number {
        const labelFont = this.font("legendLabel");
        const valueFont = this.font("legendValue");
        const titleFont = this.font("legendTitle");
        let maxRow = 0;
        this.slices.forEach(d => {
            maxRow = Math.max(maxRow, this.legendItemWidth(d, labelFont, valueFont));
        });
        if (this.settings.legend.showTitle.value && this.settings.legend.titleText.value) {
            maxRow = Math.max(maxRow, 16 + this.textWidth(String(this.settings.legend.titleText.value), titleFont));
        }
        // Prefer enough width for the unclipped "42 (48%)" value string, without swallowing the donut.
        return Math.max(100, Math.min(Math.max(Math.min(w * 0.46, 220), maxRow), w * 0.58));
    }

    private horizontalLegendHeight(w: number, h: number): number {
        const labelFont = this.font("legendLabel");
        const valueFont = this.font("legendValue");
        const titleFont = this.font("legendTitle");
        const titleOn = !!(this.settings.legend.showTitle.value && this.settings.legend.titleText.value);
        const titleH = titleOn ? titleFont.size + 6 : 0;
        const rowH = Math.max(18, labelFont.size + 10);
        let x = 8;
        let rows = 1;
        this.slices.forEach(d => {
            const itemW = this.legendItemWidth(d, labelFont, valueFont);
            if (x + itemW > w - 8 && x > 8) {
                x = 8;
                rows += 1;
            }
            x += itemW;
        });
        return Math.min(h * 0.55, Math.max(28, titleH + rows * rowH + 10));
    }

    private legendItem(slice: Slice, x: number, y: number, width: number, labelFont: FontSpec, valueFont: FontSpec, fill: string, compact = false): void {
        const row = svgEl("g", { class: "ad-legend-row", "data-index": slice.index });
        let tx = x;
        if (this.settings.legend.showMarkers.value) {
            row.appendChild(svgEl("rect", { x, y: y + 4, width: 11, height: 11, rx: 3, fill: slice.color }));
            tx += 18;
        }
        const right = this.legendValueText(slice);
        const valueW = right ? this.textWidth(right, valueFont) : 0;
        const gap = 8;
        let label = slice.label;
        if (compact) {
            const maxLabel = Math.max(0, width - (tx - x) - (right ? valueW + gap : 0));
            label = this.truncate(label, labelFont, maxLabel);
            row.appendChild(textEl(tx, y + labelFont.size + 2, label, labelFont, fill));
            if (right) {
                const valueX = tx + this.textWidth(label, labelFont) + gap;
                row.appendChild(textEl(valueX, y + valueFont.size + 2, right, valueFont, fill, "start"));
            }
        } else {
            const maxLabel = Math.max(0, width - (tx - x) - (right ? valueW + gap : 0));
            label = this.truncate(label, labelFont, maxLabel);
            row.appendChild(textEl(tx, y + labelFont.size + 2, label, labelFont, fill));
            if (right) {
                // Keep the value+percent string together, right-aligned, inside the row.
                const valueX = x + width;
                row.appendChild(textEl(valueX, y + valueFont.size + 2, right, valueFont, fill, "end"));
            }
        }
        this.svg.appendChild(row);
        this.bindSlice(row, slice);
    }

    private bindSlice(el: SVGElement, slice: Slice): void {
        el.style.cursor = "pointer";
        el.addEventListener("mouseover", (e: MouseEvent) => this.showTooltip(e, slice));
        el.addEventListener("mousemove", (e: MouseEvent) => this.moveTooltip(e, slice));
        el.addEventListener("mouseout", () => this.hideTooltip());
        el.addEventListener("click", (e: MouseEvent) => {
            e.stopPropagation();
            if (slice.identity) {
                this.selectionManager.select(slice.identity, e.ctrlKey || e.metaKey).then(() => this.applySelection());
            }
        });
        el.addEventListener("contextmenu", (e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            this.selectionManager.showContextMenu(slice.identity || {}, { x: e.clientX, y: e.clientY });
        });
    }

    private applySelection(): void {
        const selected = this.selectionManager.getSelectionIds ? this.selectionManager.getSelectionIds() : [];
        const has = selected && selected.length > 0;
        const keys = new Set((selected || []).map((id: ISelectionId) => id.getKey && id.getKey()));
        const nodes = this.svg.querySelectorAll(".ad-slice, .ad-legend-row");
        nodes.forEach(node => {
            const idx = Number(node.getAttribute("data-index"));
            const slice = this.slices.find(s => s.index === idx);
            const on = !has || !!(slice && slice.identity && keys.has(slice.identity.getKey()));
            (node as SVGElement).style.opacity = on ? "1" : "0.35";
        });
    }

    private tooltipItems(slice: Slice): VisualTooltipDataItem[] {
        const items: VisualTooltipDataItem[] = [];
        if (this.settings.tooltip.showCategory.value) {
            items.push({ displayName: "Category", value: slice.label });
        }
        const showValue = !!this.settings.tooltip.showValue.value;
        const showPercent = !!this.settings.tooltip.showPercent.value;
        if (showValue || showPercent) {
            const text = this.valuePercentText(slice.value, showValue, showPercent, this.legendUnits(), this.legendDecimals(), 0);
            items.push({ displayName: showValue && showPercent ? "Value" : (showValue ? "Value" : "Share"), value: text });
        }
        if (!items.length) {
            items.push({ displayName: slice.label, value: this.num(slice.value) });
        }
        return items;
    }

    private showTooltip(e: MouseEvent, slice: Slice): void {
        if (!this.tooltipService || !this.settings.tooltip.show.value) {
            return;
        }
        this.tooltipService.show({
            coordinates: [e.clientX, e.clientY],
            isTouchEvent: false,
            dataItems: this.tooltipItems(slice),
            identities: slice.identity ? [slice.identity] : []
        });
    }

    private moveTooltip(e: MouseEvent, slice: Slice): void {
        if (!this.tooltipService || !this.settings.tooltip.show.value) {
            return;
        }
        this.tooltipService.move({
            coordinates: [e.clientX, e.clientY],
            isTouchEvent: false,
            dataItems: this.tooltipItems(slice),
            identities: slice.identity ? [slice.identity] : []
        });
    }

    private hideTooltip(): void {
        if (this.tooltipService) {
            this.tooltipService.hide({ immediately: true, isTouchEvent: false });
        }
    }

    private font(area: "centerValue" | "centerLabel" | "legendLabel" | "legendValue" | "legendTitle" | "detail" | "message"): FontSpec {
        const global = String(this.settings.textSizes.fontFamily.value || DEFAULT_FONT);
        switch (area) {
            case "centerValue": return fontSpec(global, this.settings.center.valueSize, this.settings.center.valueFont);
            case "centerLabel": return fontSpec(global, this.settings.center.labelSize, this.settings.center.labelFont);
            case "legendLabel": return fontSpec(global, this.settings.legend.fontSize, this.settings.legend.labelFont);
            case "legendValue": return fontSpec(global, this.settings.legend.valueSize, this.settings.legend.valueFont);
            case "legendTitle": return fontSpec(global, this.settings.legend.titleSize, this.settings.legend.titleFont);
            case "detail": return fontSpec(global, this.settings.labels.fontSize, this.settings.labels.font);
            default: return fontSpec(global, this.settings.textSizes.messageSize);
        }
    }

    private colorFor(label: string): string {
        const key = label.toLowerCase().trim();
        const c = this.settings.colors;
        if (key === "in progress") return colorValue(c.inProgress, "#009A44");
        if (key === "completed" || key === "complete") return colorValue(c.completed, "#006341");
        if (key === "testing") return colorValue(c.testing, "#007E87");
        if (key === "on hold") return colorValue(c.onHold, "#6B1B7B");
        if (key === "parking lot") return colorValue(c.parkingLot, "#9E9E9E");
        if (key === "overdue") return colorValue(c.overdue, "#D71920");
        return colorValue(c.defaultColor, "#B7C9C1");
    }

    private textWidth(text: string, font: FontSpec): number {
        if (!text) {
            return 0;
        }
        if (!this.measureCtx) {
            const canvas = document.createElement("canvas");
            this.measureCtx = canvas.getContext("2d");
        }
        if (!this.measureCtx) {
            return this.textWidth(text, font);
        }
        this.measureCtx.font = `${font.italic ? "italic " : ""}${font.bold ? "700" : "400"} ${font.size}px ${font.family}`;
        const w = this.measureCtx.measureText(text).width;
        return isFiniteNumber(w) ? w : this.textWidth(text, font);
    }

    private truncate(text: string, font: FontSpec, maxW: number): string {
        if (maxW <= 0) {
            return "";
        }
        if (this.textWidth(text, font) <= maxW) {
            return text;
        }
        const ellipsis = "…";
        if (this.textWidth(ellipsis, font) > maxW) {
            return "";
        }
        let s = text;
        while (s.length && this.textWidth(s + ellipsis, font) > maxW) {
            s = s.slice(0, -1);
        }
        return s ? s + ellipsis : ellipsis;
    }

    private num(value: number): string {
        const n = isFiniteNumber(value) ? Math.round(value) : 0;
        try {
            return n.toLocaleString(this.host.locale || "en-US");
        } catch {
            return String(n);
        }
    }

    private display(value: number, units: string, decimals: number): string {
        const v = isFiniteNumber(value) ? value : 0;
        const abs = Math.abs(v);
        let n = v;
        let suffix = "";
        if (units === "Billions" || (units === "Auto" && abs >= 1e9)) {
            n = v / 1e9; suffix = "B";
        } else if (units === "Millions" || (units === "Auto" && abs >= 1e6)) {
            n = v / 1e6; suffix = "M";
        } else if (units === "Thousands" || (units === "Auto" && abs >= 1e3)) {
            n = v / 1e3; suffix = "K";
        }
        const d = Math.max(0, Math.min(4, decimals || 0));
        try {
            return n.toLocaleString(this.host.locale || "en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) + suffix;
        } catch {
            return n.toFixed(d) + suffix;
        }
    }

    private message(w: number, h: number, text: string): void {
        while (this.svg.firstChild) {
            this.svg.removeChild(this.svg.firstChild);
        }
        const font = this.font("message");
        this.svg.appendChild(textEl(w / 2 || 0, h / 2 || 0, text, font, "#666666", "middle"));
    }
}
