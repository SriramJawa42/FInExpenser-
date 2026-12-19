// Bounded numeric grammar. No JavaScript evaluation, property access, imports or user-defined functions.
const print = n => Number.isFinite(n) ? (Math.abs(n) >= 1e15 || (Math.abs(n) > 0 && Math.abs(n) < 1e-7) ? n.toExponential(8).replace(/\.?(0+)e/,"e") : Number(n.toPrecision(12)).toLocaleString("en-IN",{maximumFractionDigits:10})) : "Undefined";
const card = (title, rows, note="") => ({title,rows,note});
const finite = n => { if (!Number.isFinite(n)) throw new Error("The result is undefined or outside the supported numeric range."); return n; };
const arity = (a, n) => { if (a.length !== n) throw new Error(`Expected ${n} argument(s).`); };
const int = n => { if (!Number.isSafeInteger(n) || n < 0 || n > 170) throw new Error("Use a whole number from 0 to 170."); return n; };
const fact = n => { let v=1; for(let k=2;k<=int(n);k++) v*=k; return v; };
const gcd = (a,b) => { if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)) throw new Error("Use whole numbers."); a=Math.abs(a); b=Math.abs(b); while(b) [a,b]=[b,a%b]; return a; };
const mean = a => a.reduce((s,x)=>s+x,0)/a.length;
const stats = a => { if (!a.length) throw new Error("Enter at least one value."); return a; };
const one = f => a=>{arity(a,1);return f(a[0]);};
const two = f => a=>{arity(a,2);return f(...a);};
const fns = Object.assign(Object.create(null), {
 sqrt:one(Math.sqrt), cbrt:one(Math.cbrt), abs:one(Math.abs), exp:one(Math.exp), ln:one(Math.log), log:a=>{if(a.length===1)return Math.log10(a[0]);arity(a,2);return Math.log(a[0])/Math.log(a[1]);}, log10:one(Math.log10), log2:one(Math.log2),
 sin:one(Math.sin), cos:one(Math.cos), tan:one(Math.tan), asin:one(Math.asin), acos:one(Math.acos), atan:one(Math.atan),
 sind:one(x=>Math.sin(x*Math.PI/180)), cosd:one(x=>Math.cos(x*Math.PI/180)), tand:one(x=>Math.tan(x*Math.PI/180)),
 floor:one(Math.floor), ceil:one(Math.ceil), round:one(Math.round), sign:one(Math.sign), factorial:one(fact), pow:two(Math.pow), mod:two((a,b)=>a%b), gcd:two(gcd), lcm:two((a,b)=>a&&b?Math.abs(a/gcd(a,b)*b):0),
 ncr:two((n,r)=>{int(n);int(r);if(r>n)throw Error("r must be at most n.");let v=1;for(let i=1;i<=Math.min(r,n-r);i++)v=v*(n-i+1)/i;return Math.round(v);}),
 npr:two((n,r)=>{int(n);int(r);if(r>n)throw Error("r must be at most n.");let v=1;for(let i=0;i<r;i++)v*=n-i;return v;}),
 sum:a=>stats(a).reduce((s,x)=>s+x,0), mean:a=>mean(stats(a)), avg:a=>mean(stats(a)), average:a=>mean(stats(a)),
 min:a=>Math.min(...stats(a)), max:a=>Math.max(...stats(a)), median:a=>{const l=[...stats(a)].sort((x,y)=>x-y);return (l[Math.floor((l.length-1)/2)]+l[Math.floor(l.length/2)])/2;},
 variance:a=>{const m=mean(stats(a));return mean(a.map(x=>(x-m)**2));}, stdev:a=>Math.sqrt(fns.variance(a)),
 sample_stdev:a=>{if(a.length<2)throw Error("Need at least two values.");const m=mean(a);return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1));},
 fv:a=>{arity(a,3);const [pv,rate,n]=a;return pv*(1+rate/100)**n;},
 pv:a=>{arity(a,3);const [fv,rate,n]=a;return fv/(1+rate/100)**n;},
 irr:a=>{
   if(a.length<2||a[0]>=0||a.slice(1).some(x=>x<0)||!a.slice(1).some(x=>x>0))throw Error("IRR offline supports an initial negative outflow followed by non-negative inflows.");
   const npv=r=>a.reduce((sum,v,i)=>sum+v/(1+r)**i,0);let lo=-.999999,hi=1;
   while(npv(hi)>0&&hi<1e6)hi=hi*2+1;
   if(npv(lo)<0||npv(hi)>0)throw Error("No IRR found in the supported range.");
   for(let i=0;i<100;i++){const m=(lo+hi)/2;if(npv(m)>0)lo=m;else hi=m;}return (lo+hi)*50;
 },
 npv:a=>{if(a.length<2||a[0]<=-100)throw Error("Use npv(rate_percent, cashflow0, cashflow1, …). Rate must exceed -100%.");return a.slice(1).reduce((s,v,i)=>s+v/(1+a[0]/100)**i,0);}
});
function evaluate(expr, ans) {
 const tokens = expr.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-z_][a-z_0-9]*|[()+\-*/^%!,]/gi)||[];
 if(tokens.length>200||tokens.join("")!==expr.replace(/\s+/g,"")) throw Error("Use a valid mathematical expression.");
 let i=0,depth=0;const peek=()=>tokens[i],next=()=>tokens[i++];
 const enter=()=>{if(++depth>40)throw Error("Expression nested too deeply.");};
 function primary(){
  enter();
  let t=next(),v;
  if(t==="("){v=add();if(next()!==")")throw Error("Missing closing parenthesis.");}
  else if(t==="pi")v=Math.PI;
  else if(t==="e")v=Math.E;
  else if(t==="ans"){if(!Number.isFinite(ans))throw Error("No previous numeric answer.");v=ans;}
  else if(Object.hasOwn(fns,t)){
   if(next()!=="(")throw Error("Put function arguments in parentheses.");
   const a=[];if(peek()!==")"){a.push(add());while(peek()===","){next();a.push(add());}}
   if(next()!==")")throw Error("Missing closing parenthesis.");
   v=fns[t](a);
  } else if(t && /^(?:\d|\.)/.test(t)) v=Number(t);
  else throw Error("Unknown number or function.");
  while(peek()==="!"||peek()==="%"){v=next()==="!"?fact(v):v/100;}
  depth--;return finite(v);
 }
 function power(){let v=primary();if(peek()==="^"){next();v=finite(v**unary());}return v;}
 function unary(){if(peek()==="+"||peek()==="-"){const sign=next();return (sign==="-"?-1:1)*unary();}return power();}
 function mul(){let v=unary();while(peek()==="*"||peek()==="/"){const op=next(),n=unary();v=finite(op==="*"?v*n:v/n);}return v;}
 function add(){let v=mul();while(peek()==="+"||peek()==="-"){const op=next(),n=mul();v=finite(op==="+"?v+n:v-n);}return v;}
 const v=add();if(i!==tokens.length)throw Error("Check the expression and operators.");return finite(v);
}
function polynomial(s){
 const t=s.trim().replace(/\s/g,"").replace(/\*/g,"");
 if(!t||!/^[+\-\d.x^]+$/.test(t))return null;
 const terms=t.match(/[+-]?[^+-]+/g)||[], c=[0,0,0];
 if(terms.join("")!==t)return null;
 for(const term of terms){const m=term.match(/^([+-]?)(?:(\d+(?:\.\d+)?|\.\d+)?x(?:\^(1|2))?|(\d+(?:\.\d+)?|\.\d+))$/);if(!m)return null;c[m[4]!==undefined?0:m[3]==="2"?2:1]+=(m[1]==="-"?-1:1)*Number(m[4]??m[2]??1);}
 return c;
}
function solveEquation(t){
 const [l,r,...other]=t.replace(/^solve\s*/,"").split("=");
 if(!r||other.length||!t.includes("x"))return null;
 const a=polynomial(l),b=polynomial(r);if(!a||!b)return null;
 const [c,d,e]=a.map((v,i)=>v-b[i]);
 if(e===0){return card("Linear equation",[[t.replace(/^solve\s*/,""),d?print(-c/d):c?"No solution":"Infinitely many solutions"]],d?"Solution for x.":"");}
 const disc=d*d-4*e*c;
 if(disc<0)return card("Quadratic equation",[["Discriminant",print(disc)],["Roots",`${print(-d/(2*e))} ± ${print(Math.sqrt(-disc)/Math.abs(2*e))}i`]]);
 return card("Quadratic equation",[["x₁",print((-d+Math.sqrt(disc))/(2*e))],["x₂",print((-d-Math.sqrt(disc))/(2*e))]]);
}
const units = {
 mm:["length",.001],cm:["length",.01],m:["length",1],km:["length",1000],in:["length",.0254],ft:["length",.3048],yd:["length",.9144],mi:["length",1609.344],
 mg:["mass",.001],g:["mass",1],kg:["mass",1000],lb:["mass",453.59237],oz:["mass",28.349523125],
 ml:["volume",.001],l:["volume",1],liter:["volume",1],litre:["volume",1],
 sec:["time",1],second:["time",1],min:["time",60],minute:["time",60],hr:["time",3600],hour:["time",3600],day:["time",86400],week:["time",604800],
 sqft:["area",.09290304],sqm:["area",1],acre:["area",4046.8564224],hectare:["area",10000]
};
function convert(q){
 const m=q.match(/^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|in)\s+([a-z]+)s?$/i);if(!m)return null;
 const key=x=>Object.hasOwn(units,x)?x:x.replace(/s$/,"");
 const a=key(m[2]),b=key(m[3]),n=Number(m[1]);let result;
 if(["c","celsius","f","fahrenheit","kelvin"].includes(a)&&["c","celsius","f","fahrenheit","kelvin"].includes(b)){
   const c=/^(f|fahrenheit)$/.test(a)?(n-32)*5/9:a==="kelvin"?n-273.15:n;
   if(c< -273.15)return card("Conversion",[["Result","Below absolute zero"]]);
   result=/^(f|fahrenheit)$/.test(b)?c*9/5+32:b==="kelvin"?c+273.15:c;
 }else{if(!Object.hasOwn(units,a)||!Object.hasOwn(units,b)||units[a][0]!==units[b][0])return null;result=n*units[a][1]/units[b][1];}
 return card("Unit conversion",[[`${m[1]} ${m[2]}`,`${print(result)} ${m[3]}`]]);
}
export function math(question, ans) {
 let t=String(question||"").toLowerCase().trim().replace(/[?]$/,"");
 if(t.length>400)return null;
 t=t.replace(/^add\s+([\d.]+)\s+and\s+([\d.]+)$/,"$1+$2").replace(/^subtract\s+([\d.]+)\s+from\s+([\d.]+)$/,"$2-$1").replace(/^multiply\s+([\d.]+)\s+by\s+([\d.]+)$/,"$1*$2").replace(/^divide\s+([\d.]+)\s+by\s+([\d.]+)$/,"$1/$2");
 let c=solveEquation(t)||convert(t);if(c)return c;
 const ratio=t.match(/^(?:simplify\s+)?(?:ratio\s+)?(\d+)\s*:\s*(\d+)$/);
 if(ratio){try{const [a,b]=ratio.slice(1).map(Number),d=gcd(a,b);return card("Ratio",[["Simplified",d?`${a/d} : ${b/d}`:"Undefined"]]);}catch(e){return card("Ratio",[["Result",e.message]]);}}
 const geo=t.match(/^(?:calculate\s+)?(area|circumference)\s+(?:of\s+)?(?:a\s+)?circle\s+(?:with\s+)?(?:radius\s+)?(\d+(?:\.\d+)?)$/);
 if(geo){const r=Number(geo[2]);return card("Circle",[["Radius",print(r)],[geo[1],print(geo[1]==="area"?Math.PI*r*r:2*Math.PI*r)]],geo[1]==="area"?"Square units.":"Length units.");}

 t=t.replace(/^(?:please\s+)?(?:what(?:'s| is)|calculate|calc|compute|solve|find|how much is)\s+/,"").replace(/\s*=$/,"")
 .replace(/\b(sin|cos|tan)\s+(\d+(?:\.\d+)?)\s*(?:degrees|deg)\b/g,"$1d($2)").replace(/\bsquare root of\s+(-?[\d.]+)/g,"sqrt($1)").replace(/\bcube root of\s+(-?[\d.]+)/g,"cbrt($1)").replace(/\bfactorial of\s+(\d+)/g,"factorial($1)")
 .replace(/\b(?:plus|added to)\b/g,"+").replace(/\b(?:minus|less)\b/g,"-").replace(/\b(?:times|multiplied by|into)\b/g,"*").replace(/\b(?:divided by|over)\b/g,"/").replace(/\s+x\s+/g,"*").replace(/[×]/g,"*").replace(/[÷]/g,"/").replace(/[−]/g,"-").replace(/π/g,"pi").replace(/√\s*\(/g,"sqrt(")
 .replace(/^(mean|average|avg|median|sum|min|max|variance|stdev|gcd|lcm)\s+(?:of\s+)?([\d.,\s\-]+)$/,"$1($2)")
 .replace(/(\d+(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|crores?|cr|million|billion)\b/g,(_,n,u)=>String(Number(n)*(u==="k"||u==="thousand"?1000:/^la/.test(u)?1e5:/^cr/.test(u)?1e7:u==="million"?1e6:1e9)))
 .replace(/[₹$€£]/g,"").trim();
 // Preserve argument commas. Only strip digit grouping when no function is present.
 if(!/[a-z_]+\s*\(/.test(t))t=t.replace(/(?<=\d),(?=\d{2,3}\b)/g,"");
 if(!/^[\d\s.a-z_+\-*/^%!(),]+$/.test(t)||!/\d|\b(?:pi|ans)\b/.test(t))return null;
 const names=t.match(/(?<!\d)[a-z_][a-z_0-9]*/g)||[];
 if(names.some(n=>!Object.hasOwn(fns,n)&&!["pi","e","ans"].includes(n)))return null;
 if(!/[+\-*/^%!()]|\b(?:ans|pi)\b/.test(t))return null;
 // Reject programming-style exponent syntax as unsupported.
 if(t.includes("**"))return null;
 t=t.replace(/(?<![a-z0-9_])(\d+(?:\.\d+)?)\s*\(/g,"$1*(").replace(/\)\s*\(/g,")*(");
 try{const n=evaluate(t,ans);return {...card("Calculation",[[t.replace(/\*/g,"×").replace(/\//g,"÷"),print(n)]],/\b(?:sin|cos|tan|asin|acos|atan)\(/.test(t)?"Trigonometric angles are in radians; use sind/cosd/tand for degrees.":/\birr\(/.test(t)?"IRR is a percentage per cash-flow period.":/\b(?:variance|stdev)\(/.test(t)?"Population statistic. Use sample_stdev for a sample.":""),value:n};}
 catch(e){return card("Calculation", [["Result", e.message]]);}
}
