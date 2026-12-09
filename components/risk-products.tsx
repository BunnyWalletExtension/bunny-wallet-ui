import {
  EARN_APY, EARN_DAYS, isTier, modeledInterest, POOL_CAPITAL, products, profitCap, tierCapital, tiers,
  type Product,
} from "../lib/products";
import { productValue, simulateAllocation, usd, type Strategy } from "../lib/strategies";

const productFamilies = [
  { id: "basket", title: "Basket" },
  { id: "senior", title: "Risk tranches" },
  { id: "earn-note", title: "Earn Note" },
] as const;

export function ProductPicker({ product, change }: { product: Product; change: (product: Product) => void }) {
  const family = isTier(product) ? "senior" : product;
  return (
    <section className="product-panel" aria-labelledby="product-heading">
      <div className="product-heading"><h3 id="product-heading">Choose your exposure</h3></div>
      <div className="filter-row product-families" role="group" aria-label="Product type">
        {productFamilies.map(({ id, title }) => <button key={id} type="button" aria-pressed={family === id}
          onClick={() => { if (family !== id) change(id); }}>{title}</button>)}
      </div>
      {isTier(product) ? (
        <>
          <div className="tier-picker" role="group" aria-label="Risk tier">
            {tiers.map((tier) => <button type="button" key={tier} aria-pressed={product === tier} onClick={() => change(tier)}>
              <span className={`tier-dot ${tier}`} />
              <strong>{products[tier].title}</strong>
              <small>{tierCapital(tier) / POOL_CAPITAL * 100}% of modeled pool</small>
              <span>{tier === "senior" ? "Priority" : tier === "mezzanine" ? "Middle" : "First loss"}</span>
            </button>)}
          </div>
          <p className="product-description">{products[product].description} {
            product === "junior" ? "Profit is uncapped in the model." :
              `Modeled profit is capped at ${profitCap[product]}% for the cohort.`
          }</p>
          <p className="muted">The {usd(POOL_CAPITAL)} paper pool repays capital in order from Senior to Junior. Losses reach Junior first, then Mezzanine and Senior.</p>
        </>
      ) : <p className="product-description">{products[product].description}</p>}
    </section>
  );
}

export function RiskScenarios({ strategy, product, amount }: {
  strategy: Strategy; product: Product; amount: number;
}) {
  const tableProducts = isTier(product) ? tiers : [product];
  return (
    <div className="risk-results">
      <div className="product-heading">
        <h3>Scenario payouts</h3><span>Per {usd(amount)} allocated</span>
      </div>
      <table className="risk-table">
        <thead><tr><th scope="col">Scenario</th>
          {tableProducts.map((item) => <th key={item} scope="col" data-selected={item === product}>{products[item].title}</th>)}
        </tr></thead>
        <tbody>{strategy.scenarios.map(({ title }, scenario) => <tr key={title}>
          <th scope="row">{title}</th>
          {tableProducts.map((item) => <td key={item} data-selected={item === product}>
            {usd(productValue(strategy, item, amount, scenario))}
          </td>)}
        </tr>)}</tbody>
      </table>
      <p className="muted">Illustrative outcomes. Amounts are payouts, including any capital returned at settlement.</p>
    </div>
  );
}

export function NoteTerms({ amount, strategy }: { amount: number; strategy: Strategy }) {
  const interest = modeledInterest(amount);
  const { cost } = simulateAllocation(strategy, interest);
  return <dl className="receipt note-terms">
    <dt>Principal set aside</dt><dd>{usd(amount)}</dd>
    <dt>Modeled Earn period</dt><dd>{EARN_DAYS} days at {EARN_APY * 100}% APY</dd>
    <dt>Modeled interest earned</dt><dd>{usd(interest)}</dd>
    <dt>Interest used to buy contracts</dt><dd>{usd(cost)}</dd>
  </dl>;
}
