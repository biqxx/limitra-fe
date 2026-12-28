// Shared helpers for reconciling two different "variant" shapes:
// - the admin editor's authoring shape: attribute groups, one per dimension
//   (e.g. Colour, Storage), each option optionally carrying a colour swatch
//   or its own price override — {name, type, options:[{label|name, hex, price}]}.
// - the backend's REAL shape: a flat array of per-SKU records, confirmed live
//   via a 422 on POST /admin/products requiring "variants.0.sku",
//   "variants.0.attributes" and "variants.0.stock" on each item —
//   {sku, attributes: {Colour: 'Red', Storage: '256GB'}, stock}.
// Used by both components/admin/AdminCatalog.jsx (authoring) and
// components/pages/ProductPage.jsx (buyer-facing display/selection), so a fix
// to this reconciliation only has to happen in one place.

export function comboKey(attributes) {
  return Object.entries(attributes || {})
    .filter(([, v]) => v != null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join('|');
}

export function extractVariantAttributes(v) {
  if (!v || typeof v !== 'object') return {};
  const raw =
    (v.attributes && typeof v.attributes === 'object' && Object.keys(v.attributes).length
      ? v.attributes
      : null) ||
    (v.selected_options && typeof v.selected_options === 'object' && Object.keys(v.selected_options).length
      ? v.selected_options
      : null);

  const attrs = {};
  if (raw) {
    Object.entries(raw).forEach(([k, val]) => {
      const key = String(k || '').trim();
      const value = val != null ? String(val).trim() : '';
      if (key && value) attrs[key] = value;
    });
  } else if (v.value != null && String(v.value).trim() !== '') {
    const lbl = String(v.label || 'Option').trim() || 'Option';
    const val = String(v.value).trim();
    const lParts = lbl.split(' / ').map(s => s.trim()).filter(Boolean);
    const vParts = val.split(' / ').map(s => s.trim()).filter(Boolean);
    if (lParts.length > 1 && lParts.length === vParts.length) {
      lParts.forEach((lp, i) => { attrs[lp] = vParts[i]; });
    } else {
      attrs[lbl] = val;
    }
  }

  // Repair shifted Amazon Twister keys where "Color" received storage capacity (e.g. "256 GB")
  if (
    attrs.Color &&
    attrs['Memory Storage Capacity'] &&
    attrs['Set name'] &&
    /^\d+\s*(?:GB|TB|MB)$/i.test(attrs.Color) &&
    !/^\d+\s*(?:GB|TB|MB)$/i.test(attrs['Memory Storage Capacity'])
  ) {
    const storageVal = attrs.Color;
    const modelVal = attrs['Memory Storage Capacity'];
    const colorVal = attrs['Set name'];
    attrs.Color = colorVal;
    attrs['Memory Storage Capacity'] = storageVal;
    attrs['Set name'] = modelVal;
  }

  return attrs;
}

// Cross-multiplies every group's options into one entry per real SKU combination.
export function cartesianCombos(groups) {
  const usable = (groups || []).filter(g => g?.name && Array.isArray(g.options) && g.options.length);
  if (!usable.length) return [];
  const label = (g, o) => (g.type === 'color' ? o.name : o.label);
  const attrSets = usable.reduce(
    (acc, g) => acc.flatMap(attrs => g.options.map(o => ({ ...attrs, [g.name]: label(g, o) }))),
    [{}]
  );
  return attrSets.map(attributes => ({ attributes, key: comboKey(attributes) }));
}

export function slugPart(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 12);
}

export function defaultSku(productName, attributes) {
  const parts = [slugPart(productName).slice(0, 6) || 'PROD', ...Object.values(attributes || {}).map(v => slugPart(v).slice(0, 4))];
  return parts.filter(Boolean).join('-');
}

// Reconstructs authoring/display groups from the backend's flat per-SKU variant records,
// preserving per-option prices whenever a dimension's options carry distinct or explicit prices.
export function groupsFromFlatVariants(flat, basePrice = 0) {
  const order = [];
  const sets = new Map();
  const pricesByGroupOption = new Map();

  (flat || []).forEach(v => {
    const attrs = extractVariantAttributes(v);
    const numPrice = Number(v?.price);
    const validPrice = Number.isFinite(numPrice) && numPrice > 0 ? numPrice : null;

    Object.entries(attrs).forEach(([name, value]) => {
      if (value == null || value === '') return;
      const strVal = String(value);
      if (!sets.has(name)) {
        sets.set(name, new Set());
        order.push(name);
      }
      sets.get(name).add(strVal);

      if (validPrice !== null) {
        const goKey = `${name}:::${strVal}`;
        if (!pricesByGroupOption.has(goKey)) {
          pricesByGroupOption.set(goKey, new Set());
        }
        pricesByGroupOption.get(goKey).add(validPrice);
      }
    });
  });

  const isSingleDimension = order.length === 1;
  const numericBase = Number(basePrice) || 0;

  return order.map(name => {
    const optionLabels = [...sets.get(name)];
    // Check if every option in this dimension maps to a single consistent price
    const optionConsistentPrices = optionLabels.map(label => {
      const priceSet = pricesByGroupOption.get(`${name}:::${label}`);
      if (!priceSet || priceSet.size === 0) return null;
      if (priceSet.size === 1) return [...priceSet][0];
      return isSingleDimension ? [...priceSet][0] : null;
    });

    const distinctAcrossDimension = new Set(optionConsistentPrices.filter(p => p != null));
    const attachOptionPrice =
      isSingleDimension ||
      distinctAcrossDimension.size > 1 ||
      (distinctAcrossDimension.size === 1 && numericBase > 0 && Math.abs([...distinctAcrossDimension][0] - numericBase) >= 0.01);

    return {
      name,
      type: 'text',
      options: optionLabels.map((label, idx) => ({
        label,
        price: attachOptionPrice ? optionConsistentPrices[idx] : null,
      })),
    };
  });
}

export function stockMapFromFlatVariants(flat) {
  const map = {};
  (flat || []).forEach(v => {
    if (!v || typeof v !== 'object') return;
    const attrs = extractVariantAttributes(v);
    const key = comboKey(attrs);
    const numPrice = Number(v.price);
    const numCompareAt = Number(v.compare_at_price);
    if (key) {
      map[key] = {
        id: v.id ?? null,
        sku: v.sku || '',
        stock: v.stock ?? 0,
        price: Number.isFinite(numPrice) && numPrice > 0 ? numPrice : null,
        compare_at_price: Number.isFinite(numCompareAt) && numCompareAt > 0 ? numCompareAt : null,
        discount_percentage: Number(v.discount_percentage) || 0,
        images: Array.isArray(v.images) ? v.images : [],
        status: v.status || 'active',
        available: v.available,
        is_default: Boolean(v.is_default),
        attributes: attrs,
      };
    }
  });
  return map;
}

export function imageMapFromFlatVariants(flat) {
  const byCombo = {};
  const byOption = {};
  (flat || []).forEach(v => {
    if (!v || typeof v !== 'object') return;
    const imgs = Array.isArray(v.images)
      ? v.images.map(img => (typeof img === 'string' ? img : img?.url || img?.path)).filter(Boolean)
      : [];
    if (!imgs.length) return;
    const attrs = extractVariantAttributes(v);
    const key = comboKey(attrs);
    if (key) byCombo[key] = imgs;
    Object.entries(attrs).forEach(([k, val]) => {
      if (val == null || val === '') return;
      const optKey = `${k.toLowerCase()}:${String(val).toLowerCase()}`;
      if (!byOption[optKey]) byOption[optKey] = imgs;
    });
  });
  return { byCombo, byOption };
}
