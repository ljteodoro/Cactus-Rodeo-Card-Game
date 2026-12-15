import {mkdir,readFile,writeFile} from 'node:fs/promises';
const page=await readFile('src/index.html','utf8');
const js=await readFile('src/client.js','utf8');
let css=await readFile('src/style.css','utf8');
for(const asset of ['hat','horseshoe','star','bandana','skull','boot','cactus','tumbleweed']){
 const data=await readFile('src/assets/'+asset+'.webp');
 css=css.replace('__'+asset.toUpperCase()+'__','data:image/webp;base64,'+data.toString('base64'));
}
for(const [asset,key] of [['saloon-hero','SALOON_HERO'],['rodeo-card-back','RODEO_CARD_BACK'],['saloon-chair','SALOON_CHAIR'],['saloon-sky','SALOON_SKY']]){
 const data=await readFile('src/assets/'+asset+'.webp');
 css=css.replace('__'+key+'__','data:image/webp;base64,'+data.toString('base64'));
}
const rodeoFont=await readFile('src/assets/rodeo-woodtype.ttf');
css=css.replace('__RODEO_FONT__','data:font/ttf;base64,'+rodeoFont.toString('base64'));
const favicons=Object.fromEntries(await Promise.all(['png','ico'].map(async ext=>[ext,(await readFile('src/assets/favicon.'+ext)).toString('base64')])));
const socialImage=(await readFile('src/assets/share-image.jpg')).toString('base64');
const seo=await readFile('src/seo.js','utf8');
const analytics=await readFile('src/analytics.js','utf8');
const core=await readFile('src/core.js','utf8');
const server=await readFile('src/server.js','utf8');
await mkdir('dist/server',{recursive:true});
await writeFile('dist/server/index.js', core+'\nconst FAVICONS = '+JSON.stringify(favicons)+';\nconst SOCIAL_IMAGE = '+JSON.stringify(socialImage)+';\nconst ANALYTICS_JS = '+JSON.stringify(analytics)+';\n'+seo+'\nconst PAGE = '+JSON.stringify(page.replace('/*CSS*/',()=>css).replace('/*CLIENT*/',()=>js))+';\n'+server);
