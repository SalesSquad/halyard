import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {chromium} from "playwright";
const chrome = process.env.HALYARD_CHROME;
const children=[];
let browser;
async function serve(port){
  const origin=`http://127.0.0.1:${port}`;
  const child=spawn("npm",["run","dev","--","--host","127.0.0.1","--port",String(port),"--strictPort"],{
    cwd:new URL("../",import.meta.url),
    env:{PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR},
    detached:true,stdio:["ignore","ignore","inherit"]
  });
  children.push(child);
  for(let i=0;i<200;i++){
    if(child.exitCode!==null) throw Error("Halyard exited: "+child.exitCode);
    try{if((await fetch(origin)).ok)return origin}catch{}
    await delay(50);
  }
  throw Error("Halyard did not start");
}
try {
  const origin=await serve(Number(process.env.HALYARD_SMOKE_PORT ?? 48201));
  browser=await chromium.launch({executablePath:chrome,args:["--no-sandbox","--enable-unsafe-swiftshader"]});
  const ctx=await browser.newContext({viewport:{width:393,height:852},acceptDownloads:true});
  const unexpected=[];
  let posts=0;
  let release;
  let postSeen;
  const posted=new Promise(resolve=>{postSeen=resolve});
  const response=new Promise(resolve=>{release=resolve});
  await ctx.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(["blob:","data:"].includes(url.protocol)) return route.continue();
    if(origin!==url.origin){
      const platformAsset = url.href==="https://grok.com/grok-app-builder/extensions.js" ||
        (url.origin==="https://fonts.googleapis.com" && url.pathname==="/css2");
      if(!platformAsset)unexpected.push(url.href);
      return route.abort();
    }
    if(route.request().method()==="POST"){
      posts++;
      postSeen();
      await response;
      return route.fulfill({status:503,body:"Synthetic unavailable"});
    }
    await route.continue();
  });
  const page=await ctx.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(String(error)));
  page.setDefaultTimeout(10000);
    await page.goto(origin);
    await page.getByRole("button",{name:"Start",exact:true}).click();
    await page.getByRole("button",{name:"Pause",exact:true}).waitFor();
    const opening = page.getByRole("progressbar", { name: "Wave 1 cleared" });
    if (await opening.getAttribute("max") !== "7" || await opening.getAttribute("value") !== "0") {
      throw new Error("Opening wave gauge must start at zero of seven, even before the first arrival.");
    }
    await page.getByText("7 hostiles left", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("heading",{name:"Paused",exact:true}).waitFor();
    await page.getByRole("button",{name:"Restart",exact:true}).click();
    await page.getByRole("button",{name:"Pause",exact:true}).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("heading",{name:"Paused",exact:true}).waitFor();
    assert.equal(posts,0);
    await page.reload();
    await page.getByRole("button",{name:"Hear the briefing",exact:true}).click();
    await Promise.race([posted,delay(8000).then(()=>{throw Error("No opt-in briefing POST observed");})]);
    await page.getByRole("button",{name:"Start",exact:true}).click();
    release();
    await page.getByRole("button",{name:"Pause",exact:true}).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("heading",{name:"Paused",exact:true}).waitFor();
    assert.equal(posts,1);
    assert.equal(await page.getByText("The quartermaster is quiet.",{exact:true}).count(),0);
    console.log("PASS Halyard: start/restart/pause without POST; one explicit briefing then launch ignores late failure");
  await page.clock.install();
  await page.reload();
  await page.waitForFunction(() => window.__controlsTest);
  await page.getByRole("button", { name: "Records", exact: true }).press("Space");
  await page.getByRole("button", { name: "Back", exact: true }).waitFor();
  await page.getByRole("button", { name: "Back", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Start", exact: true }).press("Space");
  const pause = page.getByRole("button", { name: "Pause", exact: true });
  await pause.waitFor();
  await pause.press("Space");
  const resume = page.getByRole("button", { name: "Resume", exact: true });
  await resume.waitFor();
  await page.keyboard.down("ArrowRight");
  await resume.press("Space");
  try {
    await pause.waitFor();
    await page.keyboard.down("ArrowRight"); // repeats the still-held key
    await page.clock.runFor(250);
    assert.ok(
      await page.evaluate(() => window.__controlsTest.getSpeed()) < 1,
      "A movement key first pressed in the pause menu must not steer on resume",
    );
    await page.keyboard.up("ArrowRight");
    await page.keyboard.down("ArrowRight");
    await page.clock.runFor(250);
    assert.ok(
      await page.evaluate(() => window.__controlsTest.getSpeed()) > 10,
      "A new movement key in active flight must still steer",
    );
  } finally {
    await page.keyboard.up("ArrowRight");
  }
  assert.equal(posts, 1, "Keyboard menu navigation and resume never submit a POST");
  console.log("PASS Halyard: keyboard Records, Back, Start, Pause and Resume; fresh movement only");
  assert.deepEqual(errors,[]);
  assert.deepEqual(unexpected,[]);
} finally{
  await browser?.close();
  for(const child of children){try{process.kill(-child.pid,"SIGTERM")}catch{}}
}
