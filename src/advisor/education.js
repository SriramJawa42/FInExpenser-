// Offline education and clarification for common concepts. No current prices or tax-law claims.
const concepts = [
 [/\b(?:sip|systematic investment plan)\b/,"A SIP invests a fixed amount at regular intervals in an investment such as a mutual fund. The projected value depends on the assumed return, contribution timing and years; actual returns vary. Try: SIP 5000 monthly 10% 10 years."],
 [/\bmutual funds?\b/,"A mutual fund pools money from many investors to buy a portfolio. Its value fluctuates with the underlying assets, and fees and taxes affect results."],
 [/\b(?:fd|fixed deposit)\b/,"A fixed deposit holds a lump sum for a specified term at an agreed rate. Maturity depends on compounding, tenure and withdrawal terms. Try: FD 1 lakh at 7% for 5 years."],
 [/\b(?:rd|recurring deposit)\b/,"A recurring deposit takes regular monthly contributions over a term and pays interest according to the bank's calculation. Try: RD 5000 at 7% for 24 months."],
 [/\b(?:emi|amortization)\b/,"An EMI is a regular loan payment containing principal and interest. For principal P, monthly rate r and n payments, EMI = P × r × (1+r)^n / ((1+r)^n−1). Try: EMI 5 lakh at 9% for 3 years."],
 [/\b(?:cagr|annualized return|annualised return)\b/,"Compound annual growth rate measures equivalent annual growth: (ending value / starting value)^(1/years) − 1. It does not describe interim volatility. Try: CAGR 100000 to 150000 over 5 years."],
 [/\broi\b|\breturn on investment\b/,"ROI compares a gain or loss with cost: (final value − initial cost) / initial cost × 100%. It does not account for time or fees automatically. Try: ROI 10000 to 12500."],
 [/\b(?:npv|net present value)\b/,"NPV discounts future cash flows to today's value and includes the initial outflow. Try npv(10,-100000,60000,60000), where 10 is the discount rate in percent and cash flows occur at regular periods."],
 [/\b(?:irr|internal rate of return)\b/,"IRR is a discount rate that makes the net present value of a series of cash flows equal zero. Multiple or no real solutions can occur with irregular changes in cash-flow signs."],
 [/\b(?:inflation|purchasing power)\b/,"Inflation is a rise in the general price level, reducing the purchasing power of money. A price P grows to P × (1+r)^years if inflation remains constant. Try: inflation 100000 at 6% for 10 years."],
 [/\b(?:balance sheet|assets and liabilities|net worth)\b/,"A balance sheet shows assets, liabilities and equity at a particular date. Personal net worth is assets minus liabilities. A cash-flow statement instead tracks inflows and outflows over a period."],
 [/\b(?:profit margin|markup|gross profit|profit and loss)\b/,"Profit = revenue − cost. Margin = profit / revenue × 100%; markup = profit / cost × 100%. Try: cost 800 selling 1000 profit."],
 [/\b(?:credit score|credit report)\b/,"A credit score summarizes credit history using a scoring model. Payment history, credit use and recent applications may affect it. Check your own report for errors; the app cannot retrieve a live credit score."],
 [/\b(?:insurance|term insurance)\b/,"Insurance transfers defined financial risks in return for a premium. Compare coverage, exclusions, deductibles, waiting periods and claim terms. Exact needs depend on dependents, debt and existing cover."],
 [/\b(?:gst|goods and services tax)\b/,"GST is a tax applied to eligible goods or services. For exclusive price P and rate r%, total = P × (1+r/100). For an inclusive price, divide by (1+r/100). Use the rate applicable to your purchase."],
 [/\b(?:tax regime|income tax|tax slabs)\b/,"Income tax depends on the financial year, taxable income, residency, income type, deductions and applicable rules. Open Income Tax & GST for the app’s labelled-year estimate and enter your details; verify against current official rules before filing."],
 [/\b(?:stocks?|equity|shares?|bonds?|etfs?)\b/,"Equities represent ownership and can fluctuate; bonds represent lending and carry interest-rate and credit risk. Diversification, fees, liquidity and time horizon matter. No asset guarantees returns."],
 [/\b(?:depreciation)\b/,"Straight-line depreciation allocates an asset's depreciable cost evenly over its useful life: (cost − residual value) / useful years. Accounting and tax depreciation rules can differ."],
 [/\b(?:break[- ]?even)\b/,"Break-even units = fixed costs / contribution per unit, where contribution = selling price − variable cost per unit. Use positive contribution and consistent units."],
 [/\b(?:probability|statistics|variance|standard deviation)\b/,"Probability measures the chance of an event. Mean is the average; variance is average squared deviation from the mean; standard deviation is its square root. Try mean(10,20,30), median(8,2,4) or stdev(1,2,3)."],
];
export function educational(q){
 const t=q.toLowerCase();
 if(/\b(?:what (?:is|are)|meaning|define|explain|difference|how does|how .* work)\b/.test(t)){const p=concepts.find(([m])=>m.test(t));if(p)return p[1];}
 if(/\b(?:emi|loan calculator)\b/.test(t)&&/\d/.test(t))return "To estimate EMI, enter the principal, annual interest rate and tenure. Example: EMI 5 lakh at 9% for 3 years.";
 if(/\b(?:sip|fd|rd|deposit|compound interest)\b/.test(t)&&/\d/.test(t))return "Please give an amount, annual rate and tenure. Example: SIP 5000 monthly 10% for 10 years.";
 if(/\b(?:equation|calculus|integral|derivative|matrix|matrices|geometry|algebra|trigonometry|math|mathematics)\b/.test(t))return "I can evaluate numeric expressions, powers, roots, logs, trig, combinations, statistics, unit conversions and simple linear or quadratic equations offline. Examples: sqrt(144), sind(30), ncr(10,3), solve 2x+5=17. For other symbolic or multivariable problems a connected AI server is needed.";
 return null;
}
