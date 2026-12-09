// Chromium viewport checks with an Android bridge double; no device or native IO.
// NODE_PATH must expose playwright and @sparticuz/chromium (see night report).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const {chromium} = require('playwright');
const packed = require('@sparticuz/chromium');
const binary = packed.default || packed;
const root = path.resolve(__dirname,'..');
const candidate = fs.readFileSync(path.join(root,'app/src/main/assets/nutritioncoach.html'),'utf8');
const previous = cp.execFileSync('git',['show','b958ea61cfd7e098033fd30b85075fabc3460ae0:ui-25.html'],{cwd:root,encoding:'utf8'});
const day = '2026-12-09';
const fixture = () => ({
    state:{profile:{name:'Camille',sex:'female',height:175,weight:74},goal:2100,
        entries:[{id:'manual',date:day,meal:'lunch',name:'Pomme synthétique',kcal:52},
            {id:'legacy',date:day,name:'Ancienne saisie synthétique',kcal:100}]},
    foods:{'quiche aux epinards':{name:'Quiche aux épinards',category:'plats',portion:160,
        per100g:{kcal:200,proteines:0,fibres:null}}},
    meals:[{id:'quiche',date:day,time:'19:00',note:'Quiche synthétique',photo:'',nutrition:{
        aliments:[{aliment:'Quiche aux épinards',categorie:'plats',grammes:160,kcal:320,proteines:0,fibres:null}],
        note:'Mes aliments : 160 g, portion mémorisée · ≈ 200 kcal / 100 g. Origine des valeurs non enregistrée.'}}],
    backups:[],saves:0
});
async function open(context, html, seed) {
    const page = await context.newPage();
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.route('**/*',r=>{errors.push('Unexpected network: '+r.request().url());return r.abort();});
    await page.evaluate(({seed,day})=>{
        const NativeDate=Date;
        window.Date=class extends NativeDate {constructor(...a){super(...(a.length?a:[2026,11,9,12]));}};
        window.testStore=seed;
        window.NutritionHost={
            state:()=>JSON.stringify(seed.state),ready:()=>{},updateInfo:()=>'{"version":25,"status":"idle"}',
            captureMealPhoto(){},pickMealPhoto(){},savePhotoMeal:()=>false,
            photoMealsForDay:date=>JSON.stringify(seed.meals.filter(x=>x.date===date)),
            deletePhotoMeal:id=>{seed.meals=seed.meals.filter(x=>x.id!==id);return true;},
            supportsMealAnalysis:()=>true,hasApiKey:()=>false,
            analyzeMeal:()=>{throw Error('No API call allowed');},
            personalFoods:()=>JSON.stringify(seed.foods),rememberFoods:()=>true,
            fullBackup:restore=>seed.backups.push(restore),
            saveAnalyzedMeal(id,date,time,note,photo,json){
                const row={id:id||'new',date,time,note,photo,nutrition:JSON.parse(json)};
                const at=seed.meals.findIndex(x=>x.id===row.id);
                if(at<0)seed.meals.push(row);else seed.meals[at]=row;
                seed.saves++;return true;
            }
        };
    },{seed,day});
    await page.setContent(html.replace('<!-- nutrition-boot -->','<script>window.nutritionOpening=26;</script>'));
    await page.locator('#photo-log button').waitFor();
    return {page,errors};
}
async function layout(page, selector) {
    const data=await page.locator(selector).evaluate(el=>{
        const r=el.getBoundingClientRect();
        return {left:r.left,right:r.right,width:r.width,scroll:el.scrollWidth,client:el.clientWidth};
    });
    assert.ok(data.left>=-1 && data.right<=await page.evaluate(()=>innerWidth)+1,JSON.stringify(data));
    assert.ok(data.scroll<=data.client+1,JSON.stringify(data));
    return data;
}
(async()=>{
    const browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});
    const results=[];
    try {
        for(const viewport of [{width:360,height:800},{width:412,height:915}]) {
            const context=await browser.newContext({viewport,isMobile:true,hasTouch:true,deviceScaleFactor:1,
                locale:'fr-CH',timezoneId:'Europe/Zurich'});
            const seed=fixture();
            const {page,errors}=await open(context,candidate,seed);
            await page.locator('#photo-log button').click();
            assert.match(await page.locator('.nutrition-basis').innerText(),/note conservée/);
            const row=await layout(page,'.nutrition-food-row');
            const edit=page.locator('#draft-analysis-result button[aria-label="Modifier Quiche aux épinards"]');
            const touch=await edit.boundingBox(); assert.ok(touch.width>=44 && touch.height>=44);
            if(process.env.NC_SCREENSHOTS) {
                fs.mkdirSync(process.env.NC_SCREENSHOTS,{recursive:true});
                await page.screenshot({path:path.join(process.env.NC_SCREENSHOTS,`basis-${viewport.width}.png`),fullPage:true});
            }
            await edit.click();
            assert.equal(await page.evaluate(()=>document.activeElement.id),'food-edit-title');
            assert.equal(await page.locator('#food-edit-details').evaluate(el=>el.open),false);
            await layout(page,'#food-edit');
            await page.locator('#food-value-grammes').fill('80');
            await page.locator('#food-edit-confirm').click();
            assert.doesNotMatch(await page.locator('#draft-analysis-result').innerText(),/160 g|portion mémorisée/);
            await page.locator('#draft-add').click();
            const saved=await page.evaluate(()=>testStore);
            assert.equal(saved.meals.length,1);assert.equal(saved.saves,1);
            assert.equal(saved.meals[0].nutrition.aliments[0].kcal,160);
            assert.equal(saved.meals[0].nutrition.aliments[0].proteines,0);
            assert.equal(saved.meals[0].nutrition.aliments[0].fibres,null);
            assert.deepEqual(saved.state,seed.state);assert.deepEqual(saved.foods,seed.foods);
            const total=await page.locator('#total').innerText();

            const reopened=await open(context,candidate,saved);
            await reopened.page.locator('#photo-log button').click();
            assert.match(await reopened.page.locator('.nutrition-basis').innerText(),/Origine des valeurs non enregistrée/);
            await reopened.page.locator('#settings-button').click();
            await reopened.page.locator('#export-full').click();
            assert.deepEqual(await reopened.page.evaluate(()=>testStore.backups),[]);
            assert.match(await reopened.page.locator('#update-status').innerText(),/repas en cours/);
            await reopened.page.evaluate(()=>nutritionBack());
            await reopened.page.locator('#draft-cancel').click();
            await reopened.page.locator('#settings-button').click();
            await reopened.page.locator('#export-full').click();await reopened.page.locator('#import-full').click();
            assert.deepEqual(await reopened.page.evaluate(()=>testStore.backups),[false,true]);

            const old=await open(context,previous,saved);
            assert.equal(await old.page.locator('#total').innerText(),total);
            assert.match(await old.page.locator('#legacy-entries').innerText(),/Ancienne saisie synthétique/);
            await old.page.locator('#meals button').filter({hasText:'Midi'}).click();
            await old.page.locator('#meal-saved-title').click();
            assert.match(await old.page.locator('#meal-entries').innerText(),/Pomme synthétique/);
            assert.deepEqual(await old.page.evaluate(()=>testStore.state),seed.state);
            assert.equal(await old.page.evaluate(()=>testStore.meals[0].nutrition.aliments[0].kcal),160);
            assert.deepEqual(errors,[]);assert.deepEqual(reopened.errors,[]);assert.deepEqual(old.errors,[]);

            // Reduced viewport emulates space occupied by a keyboard, not a real keyboard.
            await page.setViewportSize({width:viewport.width,height:460});
            await page.locator('#photo-log button').click();
            await page.locator('#draft-analysis-result button[aria-label="Modifier Quiche aux épinards"]').click();
            await page.locator('#food-edit-details summary').first().click();
            await page.locator('#food-value-kcal').fill('170');
            if(process.env.NC_SCREENSHOTS) await page.screenshot({
                path:path.join(process.env.NC_SCREENSHOTS,`editor-reduced-${viewport.width}.png`)});
            await page.locator('#food-edit-confirm').click();
            await layout(page,'#draft-analysis-result');
            results.push({viewport,rowWidth:row.width,editTarget:{width:touch.width,height:touch.height},
                reopen:true,backwardReadUi25:true,backupGuard:true,reducedViewport:true});
            await context.close();
        }
        console.log(JSON.stringify({browser:browser.version(),bridge:'simulated',device:false,results},null,2));
    } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
