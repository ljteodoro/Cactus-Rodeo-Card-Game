import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const page=await readFile('src/index.html','utf8');
const js=await readFile('src/client.js','utf8');
let css=await readFile('src/style.css','utf8');
/* Versioned static asset URLs keep large images out of the HTML. The Worker
   serves these independently, so browsers only transfer the artwork they use
   and can reuse the same resources across visits without another download. */
const staticFiles={};
function assetURL(name,data,type){
 const hash=createHash('sha256').update(data).digest('hex').slice(0,12);
 const url='/assets/'+hash+'/'+name;
 staticFiles[url]={type,data:data.toString('base64')};
 return url;
}
for(const asset of ['hat','horseshoe','star','bandana','skull','boot','cactus','tumbleweed','saloon-hero','rodeo-card-back','saloon-chair','saloon-sky','saloon-hero-mobile','saloon-sky-mobile','rodeo-card-back-mobile','hat-mobile','horseshoe-mobile','cactus-mobile']){
 const file=asset+'.webp',data=await readFile('src/assets/'+file);
 css=css.replace('__'+asset.toUpperCase().replaceAll('-','_')+'__',assetURL(file,data,'image/webp'));
}
// The tiny local display font remains inline for a stable first paint.
const rodeoFont=await readFile('src/assets/rodeo-woodtype.ttf');
css=css.replace('__RODEO_FONT__','data:font/ttf;base64,'+rodeoFont.toString('base64'));
const audioURL=async name=>assetURL(name,await readFile('src/assets/'+name),'audio/mpeg');
const lobbyAudio=await audioURL('saloon-lobby.mp3'),tableAudio=await audioURL('saloon-table.mp3');
const clientURL=assetURL('client.js',Buffer.from(js),'text/javascript; charset=utf-8');
const favicons=Object.fromEntries(await Promise.all(['png','ico'].map(async ext=>[ext,(await readFile('src/assets/favicon.'+ext)).toString('base64')])));
const socialImage=(await readFile('src/assets/share-image.jpg')).toString('base64');
const seo=await readFile('src/seo.js','utf8');
const analytics=await readFile('src/analytics.js','utf8');
const core=await readFile('src/core.js','utf8');
const server=await readFile('src/server.js','utf8');
await mkdir('dist/server',{recursive:true});
await writeFile('dist/server/index.js', core+'\nconst STATIC_FILES = '+JSON.stringify(staticFiles)+';\nconst FAVICONS = '+JSON.stringify(favicons)+';\nconst SOCIAL_IMAGE = '+JSON.stringify(socialImage)+';\nconst ANALYTICS_JS = '+JSON.stringify(analytics)+';\n'+seo+'\nconst PAGE = '+JSON.stringify(page.replace('/*CSS*/',()=>css).replace('__CLIENT_URL__',()=>clientURL).replace('__LOBBY_AUDIO__',()=>lobbyAudio).replace('__TABLE_AUDIO__',()=>tableAudio))+';\n'+server);
