// Security metadata is approximate and informational; never used as proof of physical presence.
function clean(v,max=100){return typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,max):''}
function decoded(v){const s=clean(v,300);try{return clean(decodeURIComponent(s))}catch{return clean(s)}}
export function loginDetails(headers={},vercel=false,at=new Date()){
 const ua=clean(headers['user-agent'],512),os=/iPhone|iPad|iPod/.test(ua)?'iOS/iPadOS':/Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':/Macintosh|Mac OS X/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'Unknown OS';
 const browser=/BI Sales Mobile Flutter/.test(ua)?'BI Sales native app':/Edg(?:A|iOS)?\//.test(ua)?'Edge':/OPR\/|Opera/.test(ua)?'Opera':/Firefox\/|FxiOS\//.test(ua)?'Firefox':/Chrome\/|CriOS\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'Unknown browser';
 const device=/iPad|Tablet/.test(ua)||(/Android/.test(ua)&&!/Mobile/.test(ua))?'Tablet':/Mobile|iPhone|iPod|Android/.test(ua)?'Mobile':ua?'Desktop / other':'Unknown device';
 const location=vercel?[decoded(headers['x-vercel-ip-city']),decoded(headers['x-vercel-ip-country-region']),decoded(headers['x-vercel-ip-country'])].filter(Boolean).join(', '):'';
 return {device,os,browser,location:location||'Unavailable',location_source:location?'Approximate network location':'Unavailable',signed_in_at:at.toISOString()};
}
export function loginMessage(u,d){return `Hello ${clean(u.name,150)},\n\nA successful sign-in to your BI Sales account was recorded.\nAccount: ${clean(u.username)} (${clean(u.role)})\nDate and time (IST): ${new Date(d.signed_in_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'medium'})}\nDevice: ${d.device}\nOperating system: ${d.os}\nBrowser: ${d.browser}\nLocation: ${d.location}\nLocation is estimated from the network and may differ from your actual location.\n\nIf you did not sign in, change your password immediately and contact your administrator.`}
