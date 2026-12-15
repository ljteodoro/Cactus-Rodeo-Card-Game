import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';

const rl=createInterface({input:stdin,output:stdout});
const plan=(await rl.question('Confirm your Cloudflare account is on Workers Free (no paid plan). Type FREE to proceed: ')).trim();
if(plan!=='FREE'){rl.close();console.log('Stopped without deploying.');process.exit(0);}
const worker=(await rl.question('Public Worker name [cactus-rodeo]: ')).trim()||'cactus-rodeo';
if(!/^[a-z][a-z0-9-]{0,49}$/.test(worker)||worker.endsWith('-')){rl.close();throw new Error('Use a lower-case name with letters, numbers and hyphens.');}
const database=worker+'-db';
console.log('Will create/reuse D1 database '+database+' and deploy Worker '+worker+'. Choose a NEW name unless updating your own Cactus Rodeo deployment.');
if((await rl.question('Type DEPLOY to continue: ')).trim()!=='DEPLOY'){rl.close();process.exit(0);}
rl.close();
const npx=process.platform==='win32'?'npx.cmd':'npx';
function run(args,{capture=false,allowFailure=false}={}){
 const r=spawnSync(npx,['--yes','wrangler@4',...args],{encoding:'utf8',stdio:capture?['inherit','pipe','inherit']:'inherit',shell:process.platform==='win32',env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
 if(r.status!==0&&!allowFailure)throw new Error('Wrangler stopped at: '+args.join(' '));
 return capture?r.stdout:r.status;
}
// Users authenticate through Wrangler's official browser OAuth flow. No
// Cloudflare credentials, API tokens or cookies are saved by this project.
let auth=run(['whoami'],{allowFailure:true});
if(auth!==0)run(['login']);
function databases(){const out=run(['d1','list','--json'],{capture:true});const start=out.indexOf('['),end=out.lastIndexOf(']');if(start<0||end<start)throw new Error('Could not read database list; run wrangler d1 list --json manually.');return JSON.parse(out.slice(start,end+1));}
let db=databases().find(x=>x.name===database);
if(!db){run(['d1','create',database]);db=databases().find(x=>x.name===database)}
const id=db?.uuid||db?.id;
if(!id||!/^[0-9a-f-]{36}$/i.test(id))throw new Error('Cloudflare database UUID not found.');
let existing={};if(existsSync('wrangler.json'))existing=JSON.parse(readFileSync('wrangler.json','utf8'));
const vars=existing.name===worker?existing.vars||{}:{};
writeFileSync('wrangler.json',JSON.stringify({name:worker,main:'dist/server/index.js',compatibility_date:'2025-06-01',workers_dev:true,preview_urls:false,d1_databases:[{binding:'DB',database_name:database,database_id:id,migrations_dir:'drizzle'}],...(Object.keys(vars).length?{vars}:{})},null,2)+'\n');
const build=spawnSync(process.execPath,['build.mjs'],{stdio:'inherit'});if(build.status!==0)throw new Error('Build failed.');
run(['d1','migrations','apply','DB','--remote']);
run(['deploy']);
console.log('\nDone if Wrangler reported a successful deployment. Share the exact HTTPS workers.dev URL it printed.\nKeep the Workers plan FREE; do not upgrade to bypass a quota.');
