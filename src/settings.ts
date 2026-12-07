/*
 *  Abenathis Donut - format pane model.
 *  Global font family defaults to Calibri. Each text area has its own size
 *  plus an override font family, bold and italic.
 */
"use strict";

import powerbi from "powerbi-visuals-api";
import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";

import SimpleCard = formattingSettings.SimpleCard;
import Slice = formattingSettings.Slice;

export const MIN_FONT = 10;
export const DEFAULT_FONT = "Calibri";
export const DEFAULT_FONT_CSS = "Calibri, 'Segoe UI', Arial, sans-serif";

function range(min: number, max: number): powerbi.visuals.NumUpDownFormat {
    return {
        minValue: { type: powerbi.visuals.ValidatorType.Min, value: min },
        maxValue: { type: powerbi.visuals.ValidatorType.Max, value: max }
    };
}
function num(name: string, displayName: string, value: number, min?: number, max?: number, description?: string): formattingSettings.NumUpDown {
    const options = min !== undefined && max !== undefined ? range(min, max) : undefined;
    return new formattingSettings.NumUpDown({ name, displayName, value, description, options });
}
function toggle(name: string, displayName: string, value: boolean, description?: string): formattingSettings.ToggleSwitch {
    return new formattingSettings.ToggleSwitch({ name, displayName, value, description });
}
function color(name: string, displayName: string, value: string, description?: string): formattingSettings.ColorPicker {
    return new formattingSettings.ColorPicker({ name, displayName, value: { value }, description });
}
function text(name: string, displayName: string, value: string, placeholder = ""): formattingSettings.TextInput {
    return new formattingSettings.TextInput({ name, displayName, value, placeholder });
}
function dropdown(name: string, displayName: string, items: powerbi.IEnumMember[], index = 0): formattingSettings.ItemDropdown {
    return new formattingSettings.ItemDropdown({ name, displayName, items, value: items[index] });
}

export interface AreaFont {
    override: formattingSettings.ToggleSwitch;
    family: formattingSettings.FontPicker;
    bold: formattingSettings.ToggleSwitch;
    italic: formattingSettings.ToggleSwitch;
    slices: Slice[];
}
function areaFont(prefix: string, bold = false): AreaFont {
    const override = toggle(prefix + "OverrideFont", "Override global font family", false, "When on, this area uses its own font family instead of the global font.");
    const family = new formattingSettings.FontPicker({ name: prefix + "FontFamily", displayName: "Font family", value: DEFAULT_FONT });
    const b = toggle(prefix + "Bold", "Bold", bold);
    const i = toggle(prefix + "Italic", "Italic", false);
    return { override, family, bold: b, italic: i, slices: [override, family, b, i] };
}

export const LEGEND_POSITIONS: powerbi.IEnumMember[] = [
    { value: "Right", displayName: "Right" },
    { value: "Left", displayName: "Left" },
    { value: "Top", displayName: "Top" },
    { value: "Bottom", displayName: "Bottom" },
    { value: "Inside", displayName: "Inside" }
];
export const LABEL_POSITIONS: powerbi.IEnumMember[] = [
    { value: "Outside", displayName: "Outside" },
    { value: "Inside", displayName: "Inside" },
    { value: "Center", displayName: "Toward center" }
];
export const LABEL_CONTENTS: powerbi.IEnumMember[] = [
    { value: "Category", displayName: "Category" },
    { value: "Value", displayName: "Data value" },
    { value: "Percent", displayName: "Percent of total" },
    { value: "CategoryPercent", displayName: "Category and percent" },
    { value: "CategoryValue", displayName: "Category and value" },
    { value: "All", displayName: "Category, value and percent" }
];
export const SORT_OPTIONS: powerbi.IEnumMember[] = [
    { value: "Data", displayName: "Data order" },
    { value: "ValueDesc", displayName: "Value (descending)" },
    { value: "ValueAsc", displayName: "Value (ascending)" },
    { value: "CategoryAsc", displayName: "Category (A to Z)" },
    { value: "CategoryDesc", displayName: "Category (Z to A)" }
];
export const DISPLAY_UNITS: powerbi.IEnumMember[] = [
    { value: "None", displayName: "None" },
    { value: "Auto", displayName: "Auto" },
    { value: "Thousands", displayName: "Thousands" },
    { value: "Millions", displayName: "Millions" },
    { value: "Billions", displayName: "Billions" }
];

class TextSizesCard extends SimpleCard {
    fontFamily = new formattingSettings.FontPicker({ name: "fontFamily", displayName: "Global font family", value: DEFAULT_FONT });
    messageSize = num("messageSize", "Messages", 14, MIN_FONT, 40, "Empty-state and prompt text. Minimum 10.");
    name = "textSizes";
    displayName = "Text";
    slices: Slice[] = [this.fontFamily, this.messageSize];
}

class DonutCard extends SimpleCard {
    innerRadius = num("innerRadius", "Inner radius (%)", 66, 0, 90);
    rotation = num("rotation", "Rotation angle", 0, 0, 359);
    sliceSpacing = num("sliceSpacing", "Slice gap", 2, 0, 12, "Gap between slices, in degrees.");
    showBorder = toggle("showBorder", "Show slice borders", true);
    borderColor = color("borderColor", "Border colour", "#FFFFFF");
    borderWidth = num("borderWidth", "Border width", 1, 0, 8);
    sortBy = dropdown("sortBy", "Sort slices by", SORT_OPTIONS, 0);
    showZero = toggle("showZero", "Show zero-value categories", false);
    name = "donut";
    displayName = "Donut";
    slices: Slice[] = [this.innerRadius, this.rotation, this.sliceSpacing, this.showBorder, this.borderColor, this.borderWidth, this.sortBy, this.showZero];
}

class LegendCard extends SimpleCard {
    show = toggle("show", "Legend", true);
    topLevelSlice = this.show;
    showTitle = toggle("showTitle", "Title", false);
    titleText = text("titleText", "Title text", "Request status", "Enter legend title");
    position = dropdown("position", "Position", LEGEND_POSITIONS, 0);
    fontSize = num("fontSize", "Label text size", 12, MIN_FONT, 40, "Minimum 10.");
    fontColor = color("fontColor", "Label colour", "#202020");
    labelFont = areaFont("label", false);
    titleSize = num("titleSize", "Title text size", 12, MIN_FONT, 40, "Minimum 10.");
    titleFont = areaFont("title", true);
    valueSize = num("valueSize", "Value text size", 12, MIN_FONT, 40, "Counts and percentages. Minimum 10.");
    valueFont = areaFont("value", true);
    showCount = toggle("showCount", "Show data values", true);
    showPercent = toggle("showPercent", "Show percentages", true);
    displayUnits = dropdown("displayUnits", "Display units", DISPLAY_UNITS, 0);
    decimals = num("decimals", "Decimal places", 0, 0, 4);
    showMarkers = toggle("showMarkers", "Show colour markers", true);
    name = "legend";
    displayName = "Legend";
    slices: Slice[] = [
        this.showTitle, this.titleText, this.position,
        this.fontSize, this.fontColor, ...this.labelFont.slices,
        this.titleSize, ...this.titleFont.slices,
        this.valueSize, ...this.valueFont.slices,
        this.showCount, this.showPercent, this.displayUnits, this.decimals, this.showMarkers
    ];
}

class LabelsCard extends SimpleCard {
    show = toggle("show", "Detail labels", false);
    topLevelSlice = this.show;
    contents = dropdown("contents", "Label contents", LABEL_CONTENTS, 3);
    position = dropdown("position", "Position", LABEL_POSITIONS, 0);
    color = color("color", "Text colour", "#333333");
    fontSize = num("fontSize", "Text size", 11, MIN_FONT, 40, "Minimum 10.");
    font = areaFont("label", false);
    decimals = num("decimals", "Decimal places", 0, 0, 4);
    displayUnits = dropdown("displayUnits", "Display units", DISPLAY_UNITS, 0);
    name = "labels";
    displayName = "Detail labels";
    slices: Slice[] = [this.contents, this.position, this.color, this.fontSize, ...this.font.slices, this.decimals, this.displayUnits];
}

class CenterCard extends SimpleCard {
    show = toggle("show", "Center value", true);
    topLevelSlice = this.show;
    label = text("label", "Label", "Requests", "Enter center label");
    valueColor = color("valueColor", "Value colour", "#111111");
    valueSize = num("valueSize", "Value text size", 30, MIN_FONT, 80, "Minimum 10.");
    valueFont = areaFont("value", true);
    labelColor = color("labelColor", "Label colour", "#666666");
    labelSize = num("labelSize", "Label text size", 12, MIN_FONT, 40, "Minimum 10.");
    labelFont = areaFont("label", false);
    displayUnits = dropdown("displayUnits", "Display units", DISPLAY_UNITS, 0);
    decimals = num("decimals", "Decimal places", 0, 0, 4);
    showBackground = toggle("showBackground", "Show center background", false);
    backgroundColor = color("backgroundColor", "Background colour", "#FFFFFF");
    name = "center";
    displayName = "Center value";
    slices: Slice[] = [
        this.label, this.valueColor, this.valueSize, ...this.valueFont.slices,
        this.labelColor, this.labelSize, ...this.labelFont.slices,
        this.displayUnits, this.decimals, this.showBackground, this.backgroundColor
    ];
}

class ColorsCard extends SimpleCard {
    inProgress = color("inProgress", "In Progress", "#009A44");
    completed = color("completed", "Completed", "#006341");
    testing = color("testing", "Testing", "#007E87");
    onHold = color("onHold", "On Hold", "#6B1B7B");
    parkingLot = color("parkingLot", "Parking Lot", "#9E9E9E");
    overdue = color("overdue", "Overdue", "#D71920");
    defaultColor = color("defaultColor", "Other categories", "#B7C9C1");
    name = "colors";
    displayName = "Data colours";
    slices: Slice[] = [this.inProgress, this.completed, this.testing, this.onHold, this.parkingLot, this.overdue, this.defaultColor];
}

class TooltipCard extends SimpleCard {
    show = toggle("show", "Tooltips", true);
    topLevelSlice = this.show;
    showCategory = toggle("showCategory", "Show category", true);
    showValue = toggle("showValue", "Show data value", true);
    showPercent = toggle("showPercent", "Show percent of total", true);
    name = "tooltip";
    displayName = "Tooltips";
    slices: Slice[] = [this.showCategory, this.showValue, this.showPercent];
}

export class VisualSettings extends formattingSettings.Model {
    textSizes = new TextSizesCard();
    donut = new DonutCard();
    legend = new LegendCard();
    labels = new LabelsCard();
    center = new CenterCard();
    colors = new ColorsCard();
    tooltip = new TooltipCard();
    cards = [this.textSizes, this.donut, this.legend, this.labels, this.center, this.colors, this.tooltip];
}

export interface FontSpec { family: string; size: number; bold: boolean; italic: boolean; }

function cssFamily(raw: string): string {
    const fam = (raw || "").trim();
    if (!fam || fam === DEFAULT_FONT) {
        return DEFAULT_FONT_CSS;
    }
    return fam.indexOf(",") >= 0 ? fam : fam + ", " + DEFAULT_FONT_CSS;
}

export function fontSpec(globalFamily: string, size: formattingSettings.NumUpDown | number, area?: AreaFont, boldOverride?: boolean): FontSpec {
    const useOwn = !!(area && area.override && area.override.value);
    const family = cssFamily(useOwn && area ? String(area.family.value || "") : globalFamily);
    const raw = typeof size === "number" ? size : Number(size.value);
    return {
        family,
        size: Math.max(MIN_FONT, raw || MIN_FONT),
        bold: boldOverride !== undefined ? boldOverride : !!(area && area.bold && area.bold.value),
        italic: !!(area && area.italic && area.italic.value)
    };
}

export function colorValue(picker: formattingSettings.ColorPicker, fallback: string): string {
    const v = picker && picker.value && picker.value.value;
    return (v && String(v).trim()) || fallback;
}

export function dropdownValue(slice: formattingSettings.ItemDropdown, fallback: string): string {
    const v = slice && slice.value as powerbi.IEnumMember;
    return v && v.value !== undefined && v.value !== null ? String(v.value) : fallback;
}
