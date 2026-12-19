import { PRODUCT_CATEGORIES, type Product, type ProductCategory } from '../types';
import { sanitizeId } from './storeService';

export interface SheetMetadata {
  spreadsheetId: string;
  title: string;
  sheetNames: string[];
}

export interface ParsedSheetProduct {
  id: string;
  name: string;
  category: ProductCategory;
  unit: string;
  price: number;
  mrp?: number;
  stock: number;
  isActive: boolean;
  imageUrl?: string;
  description?: string;
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  return trimmed;
}

function normalizeCategory(raw: string): ProductCategory {
  const val = raw.trim().toLowerCase();
  if (val.includes('fruit') || val.includes('veg') || val.includes('produce')) {
    return 'Fruits & Vegetables';
  }
  if (val.includes('dairy') || val.includes('milk') || val.includes('bread') || val.includes('egg') || val.includes('bakery')) {
    return 'Dairy, Bread & Eggs';
  }
  if (val.includes('staple') || val.includes('grain') || val.includes('rice') || val.includes('oil') || val.includes('spice') || val.includes('lentil')) {
    return 'Staples & Grains';
  }
  if (val.includes('snack') || val.includes('drink') || val.includes('bev') || val.includes('juice') || val.includes('coffee')) {
    return 'Snacks & Drinks';
  }
  if (val.includes('house') || val.includes('care') || val.includes('clean') || val.includes('soap')) {
    return 'Household & Care';
  }
  const exact = PRODUCT_CATEGORIES.find((c) => c.toLowerCase() === val);
  return exact ?? 'Staples & Grains';
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<SheetMetadata> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Could not access Google Sheet (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as {
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const sheetNames = (data.sheets ?? [])
    .map((s) => s.properties?.title)
    .filter((t): t is string => Boolean(t));
  if (sheetNames.length === 0) {
    throw new Error('This spreadsheet has no worksheet tabs.');
  }
  return {
    spreadsheetId,
    title: data.properties?.title || 'Grocery Inventory Sheet',
    sheetNames,
  };
}

export async function createInventorySpreadsheet(
  products: Product[],
  accessToken: string
): Promise<SheetMetadata> {
  const sheetTitle = 'Inventory';
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: 'FreshBasket Shop Inventory' },
      sheets: [{ properties: { title: sheetTitle } }],
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Failed to create Google Sheet (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as { spreadsheetId: string; properties?: { title?: string } };
  await writeInventoryToSheet(created.spreadsheetId, sheetTitle, products, accessToken);

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || 'FreshBasket Shop Inventory',
    sheetNames: [sheetTitle],
  };
}

export function parseInventoryRows(rows: string[][]): ParsedSheetProduct[] {
  if (rows.length < 2) {
    return [];
  }

  const headers = rows[0].map((h) => String(h).trim().toLowerCase());
  const findCol = (aliases: string[], fallbackIdx?: number): number => {
    const idx = headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));
    if (idx !== -1) return idx;
    return fallbackIdx ?? -1;
  };

  const colId = findCol(['id', 'sku', 'code'], 0);
  const colName = findCol(['name', 'item', 'product', 'title'], 1);
  const colCategory = findCol(['category', 'section', 'group'], 2);
  const colUnit = findCol(['unit', 'weight', 'pack', 'size'], 3);
  const colPrice = findCol(['price', 'rate', 'selling'], 4);
  const colMrp = findCol(['mrp', 'original']);
  const colStock = findCol(['stock', 'qty', 'quantity', 'available', 'count'], 6);
  const colActive = findCol(['active', 'visible', 'status']);
  const colImage = findCol(['image', 'photo', 'img']);
  const colDesc = findCol(['desc', 'note', 'detail']);

  const parsed: ParsedSheetProduct[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const rawName = colName >= 0 ? String(row[colName] ?? '').trim() : '';
    if (!rawName) continue;

    const rawId = colId >= 0 ? String(row[colId] ?? '').trim() : '';
    const rawCat = colCategory >= 0 ? String(row[colCategory] ?? '') : '';
    const rawUnit = colUnit >= 0 ? String(row[colUnit] ?? '').trim() : '1 pc';
    const rawPrice = colPrice >= 0 ? parseFloat(String(row[colPrice] ?? '0').replace(/[^0-9.]/g, '')) : 0;
    const rawMrp = colMrp >= 0 ? parseFloat(String(row[colMrp] ?? '').replace(/[^0-9.]/g, '')) : NaN;
    const rawStock = colStock >= 0 ? parseInt(String(row[colStock] ?? '0').replace(/[^0-9-]/g, ''), 10) : 0;
    const rawActive = colActive >= 0 ? String(row[colActive] ?? 'true').trim().toLowerCase() : 'true';
    const rawImg = colImage >= 0 ? String(row[colImage] ?? '').trim() : '';
    const rawDesc = colDesc >= 0 ? String(row[colDesc] ?? '').trim() : '';

    const isActive = !['false', 'no', '0', 'hidden', 'inactive'].includes(rawActive);

    parsed.push({
      id: sanitizeId(rawId || rawName),
      name: rawName.slice(0, 100),
      category: normalizeCategory(rawCat),
      unit: (rawUnit || '1 pc').slice(0, 40),
      price: Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : 0,
      mrp: Number.isFinite(rawMrp) && rawMrp >= 0 ? rawMrp : undefined,
      stock: Number.isFinite(rawStock) && rawStock >= 0 ? rawStock : 0,
      isActive,
      imageUrl: rawImg.startsWith('http') || rawImg.startsWith('/') ? rawImg.slice(0, 500) : undefined,
      description: rawDesc ? rawDesc.slice(0, 300) : undefined,
    });
  }

  return parsed;
}

export function parseInventoryCsvText(csvText: string): ParsedSheetProduct[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }

  return parseInventoryRows(rows);
}

export async function readInventoryFromSheet(
  spreadsheetId: string,
  sheetName: string,
  accessToken: string
): Promise<ParsedSheetProduct[]> {
  const range = `${sheetName}!A1:J1000`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to read Google Sheet (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { values?: string[][] };
  return parseInventoryRows(data.values ?? []);
}

export async function writeInventoryToSheet(
  spreadsheetId: string,
  sheetName: string,
  products: Product[],
  accessToken: string
): Promise<void> {
  const header = [
    'ID',
    'Name',
    'Category',
    'Unit',
    'Price',
    'MRP',
    'Stock',
    'Active',
    'ImageURL',
    'Description',
  ];

  const rows = products.map((p) => [
    p.id,
    p.name,
    p.category,
    p.unit,
    p.price,
    p.mrp ?? p.price,
    p.stock,
    p.isActive ? 'TRUE' : 'FALSE',
    p.imageUrl ?? '',
    p.description ?? '',
  ]);

  // Clear existing range first so deleted rows don't linger
  const clearRange = `${sheetName}!A1:J1000`;
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  const writeRange = `${sheetName}!A1:J${rows.length + 1}`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: writeRange,
        majorDimension: 'ROWS',
        values: [header, ...rows],
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to update Google Sheet (${res.status}): ${errText}`);
  }
}
