"""Run against npm run dev. Requires Python Playwright and its Chromium or WebKit."""
import argparse
from lesson import returning_player
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://localhost:5173/tsunawataru/")
parser.add_argument("--browser", choices=["chromium", "webkit"], default="chromium")
parser.add_argument("--executable")
args = parser.parse_args()

with sync_playwright() as p:
 engine=getattr(p,args.browser)
 browser=engine.launch(executable_path=args.executable)
 page=browser.new_page(viewport={"width":402,"height":700},has_touch=True,is_mobile=True,locale="ja-JP")
 errors=[]
 page.on("pageerror",lambda error: errors.append(str(error)))
 returning_player(page)
 page.goto(args.url,wait_until="networkidle")
 report=page.evaluate("""async()=>{
 const {loadRig}=await import('/tsunawataru/src/scene.ts'),{newRun}=await import('/tsunawataru/src/physics.ts');
 const reports=[];
 for (const low of [false,true]){
 const rig=await loadRig(low);const world=o=>o.getWorldPosition(o.position.clone());let foot=0,seat=0,kneeFront=true;let bones=0;rig.root.traverse(o=>{if(o.isBone)bones++});
 for(let k=0;k<24;k++)for(const [roll,pitch] of [[0,0],[.15,0],[-.15,0],[0,.15],[0,-.15]]){
 rig.pose({...newRun(),roll,pitch,wheel:k*Math.PI/12});
 for(const leg of rig.legs){foot=Math.max(foot,world(leg.target).distanceTo(world(leg.sole)));kneeFront&&=(()=>{const h=world(leg.thigh),f=world(leg.foot),k=world(leg.shin),axis=f.clone().sub(h).normalize();const bend=k.sub(h);bend.addScaledVector(axis,-bend.dot(axis));const fw=rig.root.children[1].localToWorld(h.clone().set(0,0,-1)).sub(rig.root.children[1].localToWorld(h.clone().set(0,0,0)));return bend.dot(fw)>0})()}
 seat=Math.max(seat,world(rig.pelvis).distanceTo(world(rig.seat)));
 }reports.push({low,bones,foot,seat,kneeFront})}return reports}""")

 for spec in report:
  assert spec["bones"]==52 and spec["kneeFront"],spec
  assert spec["foot"]<=.010 and spec["seat"]<=.010,spec
 page.click("#start")
 page.wait_for_selector("#game:visible")
 page.click("#pause")
 distance=page.locator("#meters").inner_text()
 page.wait_for_timeout(250)
 assert page.locator("#meters").inner_text()==distance
 page.set_viewport_size({"width":700,"height":402})
 page.click("#resume")
 page.wait_for_selector("#result:visible",timeout=40000)
 score=page.locator("#total").inner_text()
 assert float(score)>0
 page.click("#again")
 page.wait_for_selector("#game:visible")
 assert float(page.locator("#meters").inner_text())<float(score)
 assert not errors,errors
 print(args.browser,report,score)
 browser.close()
