'use client';

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function fmtNgn(value, wholeOnly = false) {
  const n = num(value);
  const abs = Math.abs(n).toLocaleString('en-NG', {
    minimumFractionDigits: wholeOnly ? 0 : 2,
    maximumFractionDigits: wholeOnly ? 0 : 2,
  });
  return `${n < 0 ? '−' : ''}₦ ${abs}`;
}

function fmtSignedNgn(value) {
  const n = num(value);
  if (n > 0) return `+${fmtNgn(n)}`;
  return fmtNgn(n);
}

function fmtRate(value) {
  return num(value).toLocaleString('en-NG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function fmtPct(pct) {
  return String(Number(num(pct).toFixed(2)));
}

function fmtFx(value, currency = 'USD') {
  const code = String(currency || 'USD').toUpperCase();
  const formatted = num(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (code === 'USD') return `$${formatted}`;
  if (code === 'GBP') return `£${formatted}`;
  if (code === 'EUR') return `€${formatted}`;
  return `${code} ${formatted}`;
}

function fmtWeight(lb) {
  return String(Number(num(lb).toFixed(2)));
}

function markupSourceLabel(source) {
  if (source === 'subcategory') return 'subcategory rule';
  if (source === 'category') return 'category rule';
  if (source === 'global') return 'global rule';
  return '';
}

export function PriceBreakdown({ quote, source, product }) {
  const b = quote?.cost_breakdown && Object.keys(quote.cost_breakdown).length > 0
    ? quote.cost_breakdown
    : (source?.cost_breakdown && Object.keys(source.cost_breakdown).length > 0 ? source.cost_breakdown : null);

  const finalPriceNgn = num(b?.final_price_ngn ?? quote?.proposed_price_ngn ?? source?.final_price_ngn);
  if (!b && finalPriceNgn <= 0) return null;

  const isApproved = source?.pricing_status === 'approved';
  const isPendingQuote = !isApproved && finalPriceNgn > 0;
  const currency = String(b?.supplier_currency || quote?.supplier_currency || source?.supplier_currency || 'USD').toUpperCase();
  const supplierPrice = num(b?.supplier_price ?? quote?.supplier_price ?? source?.supplier_price);

  const marketRate = num(b?.supplier_market_rate_ngn);
  const fxBuffer = num(b?.fx_buffer_ngn);
  const effectiveRate = num(b?.supplier_effective_rate_ngn) || (marketRate + fxBuffer);
  const usdMarketRate = num(b?.usd_market_rate_ngn ?? (currency === 'USD' ? marketRate : 0));
  const usdEffectiveRate = num(b?.usd_effective_rate_ngn) || (usdMarketRate > 0 ? usdMarketRate + fxBuffer : effectiveRate);

  const supplierCostNgn = num(b?.supplier_cost_ngn);

  const markupRate = b?.profit_markup_rate != null
    ? num(b.profit_markup_rate)
    : (b?.profit_markup_basis_points != null ? num(b.profit_markup_basis_points) / 10000 : 0);
  const markupPct = markupRate * 100;
  const markupSource = markupSourceLabel(b?.profit_markup_source);
  const isSupplierMarkupModel = b?.marked_up_supplier_price_ngn != null || b?.profit_supplier_currency != null;
  const markupFx = b?.profit_supplier_currency != null ? num(b.profit_supplier_currency) : supplierPrice * markupRate;
  const markupNgn = num(b?.profit_ngn);
  const legacyCostBaseNgn = num(b?.total_cost_ngn);

  const salesTaxRate = num(b?.sales_tax_rate);
  const salesTaxPct = salesTaxRate * 100;
  const salesTaxFx = b?.sales_tax_supplier_currency != null ? num(b.sales_tax_supplier_currency) : supplierPrice * salesTaxRate;
  const salesTaxNgn = num(b?.sales_tax_ngn);

  const weightMissing = Boolean(b?.weight_missing);
  const actualWeightLb = num(b?.actual_weight_lb ?? quote?.weight_lb ?? source?.weight_lb);
  const chargeableWeightLb = num(b?.chargeable_weight_lb);
  const airCargoUsd = num(b?.air_cargo_usd);
  const rulesCargoCents = quote?.rules_snapshot?.['pricing.air_cargo_usd_cents_per_lb'];
  const airCargoUsdPerLb = b?.air_cargo_usd_per_lb != null
    ? num(b.air_cargo_usd_per_lb)
    : (rulesCargoCents != null
      ? num(rulesCargoCents) / 100
      : (chargeableWeightLb > 0 ? airCargoUsd / chargeableWeightLb : 0));
  const airCargoNgn = num(b?.air_cargo_ngn);

  const customsRate = num(b?.customs_rate);
  const customsPct = customsRate * 100;
  const customsBaseNgn = num(b?.landed_cost_ngn || (supplierCostNgn + salesTaxNgn + airCargoNgn));
  const customsNgn = num(b?.customs_ngn);

  const processingFeeNgn = num(b?.processing_fee_ngn);

  const localShippingIncluded = Boolean(b?.local_shipping_included) || num(b?.local_shipping_ngn) > 0;
  const localShippingNgn = num(b?.local_shipping_ngn);

  const rawPriceNgn = b?.raw_price_ngn != null
    ? num(b.raw_price_ngn)
    : (supplierCostNgn + markupNgn + salesTaxNgn + airCargoNgn + customsNgn + processingFeeNgn + localShippingNgn);
  const roundingUnitNgn = num(b?.rounding_unit_ngn);
  const roundingAdjustmentNgn = b?.rounding_adjustment_ngn != null
    ? num(b.rounding_adjustment_ngn)
    : (finalPriceNgn - rawPriceNgn);

  const hasActiveDiscount = Boolean(product?.discount_active) && num(product?.compare_at_price) > num(product?.price);
  const activePrice = num(product?.price);
  const compareAtPrice = num(product?.compare_at_price);
  const discountPct = num(product?.discount_percentage)
    || (compareAtPrice > 0 ? Math.round(((compareAtPrice - activePrice) / compareAtPrice) * 100) : 0);

  const hasCostComponents = b != null && (
    b.supplier_cost_ngn != null || b.air_cargo_ngn != null || b.sales_tax_ngn != null
  );
  const costPriceNgn = hasCostComponents
    ? (supplierCostNgn + airCargoNgn + salesTaxNgn)
    : num(b?.landed_cost_ngn);
  const sellingPriceNgn = isPendingQuote ? finalPriceNgn : (activePrice > 0 ? activePrice : finalPriceNgn);
  const showProfit = costPriceNgn > 0 && sellingPriceNgn > 0;
  const profitNgn = sellingPriceNgn - costPriceNgn;
  const profitMarginPct = sellingPriceNgn > 0 ? (profitNgn / sellingPriceNgn) * 100 : 0;
  const showStandaloneStorefrontRow = activePrice > 0 && Math.abs(activePrice - finalPriceNgn) >= 0.01 && (isPendingQuote || !hasActiveDiscount);

  const items = b ? [
    {
      key: 'supplier',
      label: 'Supplier price',
      formula: `${fmtFx(supplierPrice, currency)} × ₦${fmtRate(effectiveRate)}/${currency}`,
      amount: supplierCostNgn,
    },
    {
      key: 'markup',
      label: `Markup (×${fmtPct(markupPct)}%)`,
      pill: markupSource,
      formula: isSupplierMarkupModel
        ? `${fmtFx(supplierPrice, currency)} × ${fmtPct(markupPct)}% = ${fmtFx(markupFx, currency)} × ₦${fmtRate(effectiveRate)}/${currency}`
        : `${fmtNgn(legacyCostBaseNgn)} × ${fmtPct(markupPct)}%`,
      amount: markupNgn,
    },
    {
      key: 'sales_tax',
      label: `Sales tax (${fmtPct(salesTaxPct)}%)`,
      formula: salesTaxRate > 0
        ? `${fmtFx(supplierPrice, currency)} × ${fmtPct(salesTaxPct)}% = ${fmtFx(salesTaxFx, currency)} × ₦${fmtRate(effectiveRate)}/${currency}`
        : '0% tax applied',
      amount: salesTaxNgn,
    },
    {
      key: 'air_cargo',
      label: chargeableWeightLb > 0 ? `Air cargo (${fmtWeight(chargeableWeightLb)} lb)` : 'Air cargo',
      formula: weightMissing || chargeableWeightLb <= 0
        ? 'Weight not provided (0 lb)'
        : `${fmtWeight(chargeableWeightLb)} lb${actualWeightLb > 0 && Math.abs(actualWeightLb - chargeableWeightLb) > 0.001 ? ` (rounded up from ${fmtWeight(actualWeightLb)} lb)` : ''}${airCargoUsdPerLb > 0 ? ` × ${fmtFx(airCargoUsdPerLb, 'USD')}/lb` : ''} = ${fmtFx(airCargoUsd, 'USD')} × ₦${fmtRate(usdEffectiveRate)}/USD`,
      amount: airCargoNgn,
    },
    {
      key: 'customs',
      label: `Customs duty (${fmtPct(customsPct)}%)`,
      formula: customsRate > 0
        ? `${fmtPct(customsPct)}% × ${fmtNgn(customsBaseNgn)} (supplier + sales tax + air cargo)`
        : '0% customs duty applied',
      amount: customsNgn,
    },
    {
      key: 'processing',
      label: 'Processing fee',
      formula: processingFeeNgn > 0 ? 'Fixed processing fee' : 'No processing fee',
      amount: processingFeeNgn,
    },
    {
      key: 'local_delivery',
      label: 'Local delivery',
      formula: localShippingIncluded
        ? 'Included in selling price'
        : 'Not included (charged separately at checkout)',
      amount: localShippingNgn,
    },
  ] : [];

  return (
    <div className="adm-supplier-quote">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <span className="muted" style={{ fontSize: 13 }}>
          {isApproved ? 'Approved selling price' : 'Proposed selling price'}
        </span>
        <b style={{ fontSize: 17, fontFamily: 'var(--font-display)' }}>{fmtNgn(finalPriceNgn)}</b>
      </div>

      {b && (
        <>
          <div className="adm-price-fx">
            <span>
              <b>FX rate ({currency}):</b>{' '}
              {fxBuffer > 0
                ? `₦${fmtRate(marketRate)} market + ₦${fmtRate(fxBuffer)} buffer = ₦${fmtRate(effectiveRate)}/${currency}`
                : `₦${fmtRate(effectiveRate)}/${currency}`}
            </span>
            {currency !== 'USD' && usdMarketRate > 0 && (
              <span>
                <b>Cargo FX (USD):</b>{' '}
                {fxBuffer > 0
                  ? `₦${fmtRate(usdMarketRate)} market + ₦${fmtRate(fxBuffer)} buffer = ₦${fmtRate(usdEffectiveRate)}/USD`
                  : `₦${fmtRate(usdEffectiveRate)}/USD`}
              </span>
            )}
          </div>

          <div className="adm-price-rows" role="table" aria-label="Price calculation breakdown">
            {items.map(item => (
              <div key={item.key} className="adm-price-row" role="row">
                <div className="adm-price-row-main" role="cell">
                  <div className="adm-price-row-label">
                    <span>{item.label}</span>
                    {item.pill && <span className="adm-price-pill">{item.pill}</span>}
                  </div>
                  <div className="adm-price-row-formula">{item.formula}</div>
                </div>
                <div className="adm-price-row-val" role="cell">{fmtNgn(item.amount)}</div>
              </div>
            ))}

            <div className="adm-price-row sub" role="row">
              <div className="adm-price-row-main" role="cell">
                <div className="adm-price-row-label"><span>Subtotal (before rounding)</span></div>
                <div className="adm-price-row-formula">Sum of all cost components above</div>
              </div>
              <div className="adm-price-row-val" role="cell">{fmtNgn(rawPriceNgn)}</div>
            </div>

            <div className="adm-price-row" role="row">
              <div className="adm-price-row-main" role="cell">
                <div className="adm-price-row-label"><span>Rounding adjustment</span></div>
                <div className="adm-price-row-formula">
                  {roundingUnitNgn > 0
                    ? `Rounded up to nearest ${fmtNgn(roundingUnitNgn, true)}`
                    : 'No rounding adjustment'}
                </div>
              </div>
              <div className="adm-price-row-val" role="cell">{fmtSignedNgn(roundingAdjustmentNgn)}</div>
            </div>

            <div className="adm-price-row total" role="row">
              <div className="adm-price-row-main" role="cell">
                <div className="adm-price-row-label"><span>Total calculated price</span></div>
                <div className="adm-price-row-formula">
                  {Math.abs(roundingAdjustmentNgn) >= 0.005
                    ? `${fmtNgn(rawPriceNgn)} ${roundingAdjustmentNgn > 0 ? '+' : '−'} ${fmtNgn(Math.abs(roundingAdjustmentNgn))}`
                    : 'Exact sum of cost components'}
                </div>
              </div>
              <div className="adm-price-row-val" role="cell">{fmtNgn(finalPriceNgn)}</div>
            </div>

            {hasActiveDiscount && (
              <>
                <div className="adm-price-row discount" role="row">
                  <div className="adm-price-row-main" role="cell">
                    <div className="adm-price-row-label"><span>Active discount (−{discountPct}%)</span></div>
                    <div className="adm-price-row-formula">
                      Slashed from {fmtNgn(compareAtPrice)}
                    </div>
                  </div>
                  <div className="adm-price-row-val" role="cell">{fmtNgn(activePrice - compareAtPrice)}</div>
                </div>
                <div className="adm-price-row total" role="row">
                  <div className="adm-price-row-main" role="cell">
                    <div className="adm-price-row-label"><span>Current storefront price</span></div>
                    <div className="adm-price-row-formula">Discounted selling price live on storefront</div>
                  </div>
                  <div className="adm-price-row-val" role="cell">{fmtNgn(activePrice)}</div>
                </div>
              </>
            )}

            {showStandaloneStorefrontRow && (
              <div className="adm-price-row total" role="row">
                <div className="adm-price-row-main" role="cell">
                  <div className="adm-price-row-label"><span>Current storefront price</span></div>
                  <div className="adm-price-row-formula">
                    {isPendingQuote ? 'Live on storefront until you approve the new price' : 'Live selling price on storefront'}
                  </div>
                </div>
                <div className="adm-price-row-val" role="cell">{fmtNgn(activePrice)}</div>
              </div>
            )}

            {showProfit && (
              <div className={`adm-price-row profit${profitNgn <= 0 ? ' loss' : ''}`} role="row">
                <div className="adm-price-row-main" role="cell">
                  <div className="adm-price-row-label">
                    <span>Profit</span>
                    <span className="adm-price-pill">
                      {fmtPct(profitMarginPct)}% margin
                    </span>
                  </div>
                  <div className="adm-price-row-formula">
                    {fmtNgn(sellingPriceNgn)} ({isPendingQuote ? 'proposed price' : (activePrice > 0 ? (hasActiveDiscount ? 'discounted storefront price' : 'storefront price') : 'proposed price')}) − {fmtNgn(costPriceNgn)} (supplier + air cargo + tax)
                  </div>
                </div>
                <div className="adm-price-row-val" role="cell">{fmtNgn(profitNgn)}</div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
