import {integrationConfiguration} from '../integration-status.mjs';
const checks=integrationConfiguration();
// Only variable names and statuses are printed, including on invalid config.
console.table(checks.map(({label,state,missing})=>({integration:label,status:state,missing:missing.join(', ')})));
for(const c of checks)console.log(c.label+': '+c.message);
console.log('Provider delivery, database access and live synchronization are not tested by this command.');
if(checks.some(c=>['MISSING','INVALID'].includes(c.state)))process.exitCode=1;
