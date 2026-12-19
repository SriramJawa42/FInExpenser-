import { parseQuick } from "../scan/quick";
import { moneyAmount } from "./appTools.js";

const prefix=/^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:add|log|record|enter|note(?: down)?)\b\s*/i;
const costWords=/\b(?:coffee|tea|breakfast|lunch|dinner|snack|food|grocer\w*|milk|fuel|petrol|diesel|uber|ola|taxi|bus|train|rent|electricity|shopping|salary|bonus|refund|freelance|movie|swiggy|zomato|amazon|restaurant|parking|medicine)\b/i;
export function transactionIntent(q,opts,data,pending){
 const explicit=prefix.test(q)||/^(?:i\s+)?(?:spent|paid|bought|received|earned)\b/i.test(q);
 const priorNote=(data.tx||[]).some(x=>x.note&&q.toLowerCase().startsWith(x.note.toLowerCase()));
 const shortCost=costWords.test(q)||priorNote;
 if(pending&&(moneyAmount(q)!=null||/^(?:₹|rs\.?\s*)?\d[\d,.]*(?:\s*(?:k|lakhs?|crores?))?(?:\s+(?:upi|cash|card|bank|today|yesterday)){1,2}$/i.test(q)))q=`${pending} ${q}`;
 else if(!explicit&&(!shortCost||/\b(how|what|where|why|when|compare|total|average|budget|calculate|cost of|price of|show|price|summary|spending|expenses|spent on|did i)\b/i.test(q)||/[?]/.test(q)||q.length>90))return null;
 // Keep an explicit income/expense choice before removing the command.
 const typedIncome=/\b(income|salary|received|credited|refund|bonus|earned|got paid)\b/i.test(q);
 const typedExpense=/^\s*(?:(?:please )?(?:add|log|record|enter)\s+)?(?:an?\s+)?expense\b/i.test(q);
 const body=q.replace(prefix,"").replace(/^(?:an?\s+)?(?:expense|income|transaction)\s*(?:of|for)?\s*/i,"").replace(/^i\s+/i,"").replace(/(\d[\d,]*(?:\.\d{1,2})?)\s+(thousand|lakhs?|lacs?|crores?|cr)\b/gi,(_,n,u)=>String(moneyAmount(n+" "+u)||n));
 const p=parseQuick(body,{expense:opts.expense,income:opts.income,methods:opts.methods,merchantMap:data.merchantMap||{}});
 if(!p)return null;
 if(typedIncome&&!typedExpense){p.type="income";if(!opts.income.includes(p.category))p.category=/\bsalary\b/i.test(q)&&opts.income.includes("Salary")?"Salary":opts.income.includes("Other")?"Other":opts.income[0];}
 if(typedExpense){p.type="expense";if(!opts.expense.includes(p.category))p.category=opts.expense.includes("Miscellaneous")?"Miscellaneous":opts.expense[0];}
 if(p.amount>0&&p.amount<=1e12&&Number.isFinite(p.amount))return {kind:"draft",prefill:p};
 if(p.amount===""||p.amount===0){const note=body.trim();return {kind:"clarify",pending:note||q,text:`How much was ${note||"the transaction"}? Enter the amount, or type a new question.`};}
 return {kind:"clarify",text:"Enter a valid positive amount before saving."};
}
