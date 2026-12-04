const fs = require('node:fs');
const p = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const { HOME, GITHUB_WORKSPACE: workspace } = process.env;
const segments = require('./t066-maven-segments.cjs');
const modes = ['red', 'green', 'maven'];
const browsers = ['chromium', 'firefox', 'webkit'];
const variables = ['MAVEN_USER_HOME', 'PLAYWRIGHT_BROWSERS_PATH', 'XDG_CACHE_HOME'];
const operations = new Set(['environment','probe','java','npm','install','maven','environment-red','environment-green','probe-red','probe-green','maven-red','maven-green',...browsers]);
const expectedHome = {red: '/tmp/feature010-home', green: workspace && p.join(workspace, 'target/feature010-home')};
const reason = value => /EACCES|permission denied|operation not permitted/i.test(value) ? 'permission'
  : /ENOENT|not found|does not exist/i.test(value) ? 'missing' : 'other';
const run = (command, args, cwd = workspace) => {
  const ran = spawnSync(command, args, {cwd, encoding:'utf8', maxBuffer:32*1024*1024});
  return {exit: ran.status ?? (ran.error?.code === 'EACCES' ? 126 : 70),
    stderr: String(ran.stderr || ran.error?.code || ''), stdout: String(ran.stdout || '')};
};
const emit = row => process.stderr.write('T066_HOME ' + JSON.stringify(row) + '\n');
const receipt = result => ({exit:result.exit,reason:result.exit===0?'ok':reason(result.stderr)});

function mount(path) {
  const match = fs.readFileSync('/proc/self/mountinfo', 'utf8').trim().split('\n').map(line => {
    const [left, right] = line.split(' - ');
    const cols = left.split(' ');
    return {target:cols[4], flags:cols[5]?.split(',') ?? [], fs:right?.split(' ')[0]};
  }).filter(row => row.target === '/' || path === row.target || path.startsWith(row.target + '/'))
    .sort((a,b)=>b.target.length-a.target.length)[0];
  assert(match);
  return {fs:match.fs, noexec:match.flags.includes('noexec'), nosuid:match.flags.includes('nosuid'),
    nodev:match.flags.includes('nodev'), writable:match.flags.includes('rw')};
}

function file(path, label) {
  if (!path || !fs.existsSync(path)) return null;
  const stat = fs.lstatSync(path);
  const resolved = fs.realpathSync(path);
  assert(resolved===path && !stat.isSymbolicLink());
  return {path:label, uid:stat.uid, gid:stat.gid, mode:(stat.mode & 0o777).toString(8), mount:mount(path)};
}

function env(mode, segmented = false) {
  assert.equal(HOME,expectedHome[mode]);
  const indirect=Object.fromEntries(variables.map(key=>[key,process.env[key]===undefined?'unset':'set']));
  assert(Object.values(indirect).every(value=>value==='unset'));
  const raw=run('git',['status','--porcelain=v1','--untracked-files=all']);
  const cfg=run('git',['config','--local','--name-only','--get-regexp','^(credential\\.|http\\..*\\.extraheader|remote\\..*\\.url)']);
  const index=execFileSync('git',['ls-files','--stage','mvnw'],{cwd:workspace,encoding:'utf8'}).split(/\s+/)[0];
  assert(raw.exit===0&&raw.stdout===''&&cfg.exit===1&&cfg.stdout===''&&index==='100755');
  emit({op:segmented?'environment-'+mode:'environment',exit:0,home:file(HOME,mode==='red'?'/tmp/feature010-home':'volume/target/feature010-home'),
    tmp:mount('/tmp'),index,wrapper:file(p.join(workspace,'mvnw'),'mvnw'),variables:indirect,clean:true,credentialConfig:false});
  const fixture=p.join(HOME,'.t066-exec');
  fs.copyFileSync('/usr/bin/true',fixture,fs.constants.COPYFILE_EXCL);
  fs.chmodSync(fixture,0o700);
  try {
    const check=run('/bin/sh',['-c','exec "$1"','sh',fixture]);
    emit({op:segmented?'probe-'+mode:'probe',...receipt(check),file:file(fixture,'.t066-exec')});
    assert.equal(check.exit,mode==='red'?126:0);
  } finally {fs.unlinkSync(fixture);}
}

function maven() {
  const result=run('./mvnw',['--version']);
  const distribution=p.join(HOME,'.m2','wrapper','dists','apache-maven-3.9.16');
  const paths=fs.existsSync(distribution)?fs.readdirSync(distribution)
    .filter(name=>/^[a-f0-9]{1,40}$/.test(name))
    .map(name=>p.join(distribution,name,'bin','mvn')).filter(name=>fs.existsSync(name)):[];
  assert(paths.length<=1);
  const exe=paths[0];
  const inner=exe?run(exe,['--version']):null;
  const detail={op:'maven',...receipt(result),version:/Apache Maven 3\.9\.16\b/.test(result.stdout)?'3.9.16':null,
    binary:exe?file(exe,p.relative(HOME,exe)):null,directExit:inner?.exit??null,
    namedByWrapper:!!exe&&result.stderr.includes(exe)};
  emit(detail);
  return detail;
}

async function smoke(){
  const library=createRequire(p.join(workspace,'frontend','package.json'))('@playwright/test');
  const answer=[];
  for(const name of browsers){
    const operation={op:name,exit:0,reason:'ok',launch:false,navigate:false,evaluate:false,close:false,binary:null,pathFromError:false};
    const engine=library[name];
    let browser;
    let exe=engine.executablePath();
    try{
      browser=await engine.launch();
      operation.launch=true;
      const page=await browser.newPage();
      await page.goto('data:text/html,<title>T066</title>');
      operation.navigate=true;
      operation.evaluate=(await page.evaluate(()=>document.title))==='T066';
      assert(operation.evaluate);
    }catch(error){
      const message=String(error);
      operation.exit=1;operation.reason=reason(message);
      const path=message.match(/<launching>\s+(\/\S+\/ms-playwright\/[A-Za-z0-9_./-]+)(?=\s|$)/)?.[1] ??
        message.match(/spawn (\/\S+\/ms-playwright\/[A-Za-z0-9_./-]+) EACCES\b/)?.[1];
      if(path && path.startsWith(p.join(HOME,'.cache','ms-playwright')+'/') && fs.existsSync(path)) {
        exe=path;operation.pathFromError=true;
      }
    }finally{
      if(browser){
        try {await browser.close();operation.close=true;}
        catch {operation.exit=1;operation.reason='other';}
      }
    }
    if(exe.startsWith(p.join(HOME,'.cache','ms-playwright')+'/'))operation.binary=file(exe,p.relative(HOME,exe));
    emit(operation);
    answer.push(operation);
  }
  return answer;
}

async function red(){
  env('red');
  const java=run('java',['--version']);
  emit({op:'java',...receipt(java)});
  assert.equal(java.exit,0);
  const mv=maven();
  const frontend=p.join(workspace,'frontend');
  const npm=run('npm',['ci'],frontend);
  emit({op:'npm',...receipt(npm)});
  assert.equal(npm.exit,0);
  const install=run('node',['node_modules/@playwright/test/cli.js','install',...browsers],frontend);
  emit({op:'install',...receipt(install)});
  assert.equal(install.exit,0);
  const installed=await smoke();
  assert(redConfirmed(new Map([['maven',mv],...installed.map(item=>[item.op,item])])));
  return 126;
}

function keyset(value, keys) {
  assert(value && Object.keys(value).sort().join(',')===[...keys].sort().join(','));
}
function validFile(f) {
  if(f===null)return;
  keyset(f,['path','uid','gid','mode','mount']);
  assert(/^(?:mvnw|\.t066-exec|\/tmp\/feature010-home|volume\/target\/feature010-home|\.m2\/wrapper\/dists\/apache-maven-3\.9\.16\/[a-f0-9]+\/bin\/mvn|\.cache\/ms-playwright\/(?:[A-Za-z0-9_-]+\/)+[A-Za-z0-9_.-]+)$/.test(f.path));
  assert([f.uid,f.gid].every(id=>Number.isInteger(id)&&id>=0)&&/^[0-7]{3,4}$/.test(f.mode));
  validMount(f.mount);
}
function validMount(m){
  keyset(m,['fs','noexec','nosuid','nodev','writable']);
  assert(['tmpfs','ext4','xfs','overlay','btrfs'].includes(m.fs));
  assert([m.noexec,m.nosuid,m.nodev,m.writable].every(v=>typeof v==='boolean'));
}
function validate(row){
  assert(operations.has(row.op)&&Number.isInteger(row.exit)&&row.exit>=0&&row.exit<=255);
  if (['maven-red', 'maven-green'].includes(row.op)) {
    segments.validate(row, validFile);
    return;
  }
  if (['environment', 'environment-red', 'environment-green'].includes(row.op)) {
    keyset(row,['op','exit','home','tmp','index','wrapper','variables','clean','credentialConfig']);
    validFile(row.home);validFile(row.wrapper);validMount(row.tmp);
    keyset(row.variables,variables);
    assert(Object.values(row.variables).every(v=>['unset','set'].includes(v)));
    assert(row.clean===true&&row.credentialConfig===false&&row.index==='100755');
    return;
  }
  assert(['ok','permission','missing','other'].includes(row.reason));
  if (['probe', 'probe-red', 'probe-green'].includes(row.op)) {
    keyset(row,['op','exit','reason','file']);
    validFile(row.file);
  }else if(row.op==='maven'){
    keyset(row,['op','exit','reason','version','binary','directExit','namedByWrapper']);
    assert(row.version===null||row.version==='3.9.16');
    assert(row.directExit===null||Number.isInteger(row.directExit)&&row.directExit>=0&&row.directExit<=255);
    assert(typeof row.namedByWrapper==='boolean');
    validFile(row.binary);
  }else if(browsers.includes(row.op)){
    keyset(row,['op','exit','reason','launch','navigate','evaluate','close','binary','pathFromError']);
    assert(['launch','navigate','evaluate','close','pathFromError'].every(key=>typeof row[key]==='boolean'));
    validFile(row.binary);
  }else keyset(row,['op','exit','reason']);
}
function redConfirmed(map) {
  const mv=map.get('maven');
  return mv?.exit===126&&mv.directExit===126&&mv.reason==='permission'&&mv.namedByWrapper===true&&mv.binary?.mount.noexec===true&&
    browsers.every(name=>{const x=map.get(name);return x?.exit===1&&x.reason==='permission'&&!x.launch&&
      x.binary?.mount.noexec===true;});
}
function harvest(log,destination){
  const raw=fs.readFileSync(log,'utf8');
  const lines=raw.split('\n').filter(line=>line.startsWith('T066_HOME '));
  assert(lines.length<=12&&lines.every(line=>line.length<=1800));
  const rows=lines.map(line=>JSON.parse(line.slice(10)));
  rows.forEach(validate);
  assert.equal(rows.length,new Set(rows.map(row=>row.op)).size);
  fs.writeFileSync(destination,JSON.stringify(rows)+'\n',{flag:'wx',mode:0o600});
}
function publish(which,metaPath){
  assert(modes.includes(which)&&/^target\/feature010-evidence\/gha-[a-z0-9_-]{1,92}\/ci-metadata\.json$/.test(metaPath||''));
  const meta=JSON.parse(fs.readFileSync(metaPath,'utf8'));
  const sandboxPath=p.join(p.dirname(metaPath),'sandbox.json');
  const sandbox=fs.existsSync(sandboxPath)?JSON.parse(fs.readFileSync(sandboxPath,'utf8')):null;
  if(sandbox){
    keyset(sandbox,['image','provisionExit','candidateExit','transferExit','isolated','cleaned']);
    assert(/^sha256:[a-f0-9]{64}$/.test(sandbox.image));
    for(const key of ['provisionExit','candidateExit','transferExit'])
      assert(sandbox[key]===null||Number.isInteger(sandbox[key])&&sandbox[key]>=0&&sandbox[key]<=255);
    assert(typeof sandbox.isolated==='boolean'&&typeof sandbox.cleaned==='boolean');
  }
  const saved=p.join(process.env.RUNNER_TEMP,'t066-home-probes.json');
  const rows=fs.existsSync(saved)?JSON.parse(fs.readFileSync(saved,'utf8')):[];
  rows.forEach(validate);
  const map=new Map(rows.map(row=>[row.op,row]));
  assert.equal(map.size,rows.length);
  const environment=map.get('environment'),probe=map.get('probe');
  const rejection=which==='red';
  const initial=environment?.exit===0&&environment.home?.uid===2000&&environment.home?.gid===2000&&environment.home?.mode==='700'&&
    environment.tmp?.noexec===true&&environment.home.mount.noexec===rejection&&(Number.parseInt(environment.wrapper.mode,8)&0o100)!==0&&environment.wrapper.mount.noexec===false;
  const runtime=rejection ?
    redConfirmed(map)&&probe?.exit===126&&probe.reason==='permission'&&['java','npm','install'].every(key=>map.get(key)?.exit===0)
    : probe?.exit===0&&browsers.every(name=>{const x=map.get(name);return x?.exit===0&&x.launch&&x.navigate&&x.evaluate&&x.close&&x.binary?.mount.noexec===false;})&&
      (meta.stage.startsWith('real-') ? map.get('maven')?.version==='3.9.16'&&map.get('maven')?.exit===0&&map.get('maven')?.binary?.mount.noexec===false : true);
  const segmentEnvironment = (profile, noexec, probeExit) => {
    const entry = map.get('environment-' + profile);
    const check = map.get('probe-' + profile);
    return entry?.exit === 0 && entry.tmp.noexec && entry.tmp.nosuid && entry.tmp.nodev &&
      entry.home?.uid === 2000 && entry.home?.gid === 2000 && entry.home?.mode === '700' &&
      entry.home.mount.noexec === noexec && entry.wrapper?.mode === '700' && !entry.wrapper.mount.noexec &&
      check?.exit === probeExit;
  };
  const matchesReceipt = (name, value) => {
    const filename = p.join(p.dirname(metaPath), name);
    return fs.existsSync(filename) && fs.readFileSync(filename, 'utf8') === String(value) + '\n';
  };
  const redMaven = map.get('maven-red');
  const greenMaven = map.get('maven-green');
  const gate = which === 'maven' && segmentEnvironment('red', true, 126) &&
    segmentEnvironment('green', false, 0) && redMaven && matchesReceipt('maven-red.exit', redMaven.exit) && greenMaven?.exit === 0 &&
    greenMaven.version === '3.9.16' && greenMaven.binary?.uid === 2000 && greenMaven.binary?.gid === 2000 &&
    !greenMaven.binary.mount.noexec && (Number.parseInt(greenMaven.binary.mode, 8) & 0o100) !== 0 &&
    greenMaven.operations.map(row => row.tool).join(',') === segments.tools.join(',') &&
    greenMaven.operations.every(row => row.exit === 0) &&
    greenMaven.operations.find(row => row.tool === 'wget').bytes > 0 &&
    matchesReceipt('validation.exit', 0);
  const approved=Boolean((which === 'maven' ? gate : initial && runtime) && sandbox?.isolated && sandbox.cleaned &&
    sandbox.provisionExit === 0 && sandbox.transferExit === 0 && sandbox.candidateExit === (rejection ? 126 : 0));
  const sha=process.env.GITHUB_SHA, runId=process.env.GITHUB_RUN_ID,attempt=process.env.GITHUB_RUN_ATTEMPT;
  assert(/^[a-f0-9]{40}$/.test(sha)&&/^\d+$/.test(runId)&&/^\d+$/.test(attempt)&&meta.checkout.head===sha);
  assert(['controlled-root','controlled-api','real-root','real-api'].includes(meta.stage));
  const dir=p.join(process.env.RUNNER_TEMP,'t066-home-publication');
  fs.mkdirSync(dir,{mode:0o700});
  const bytes=Buffer.from(JSON.stringify({sha,runId,attempt,stage:meta.stage,context:meta.context,mode:which,approved,sandbox,probes:rows},null,2)+'\n');
  fs.writeFileSync(p.join(dir,'diagnosis.json'),bytes,{flag:'wx'});
  fs.writeFileSync(p.join(dir,'manifest.json'),JSON.stringify([{path:'diagnosis.json',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}],null,2)+'\n',{flag:'wx'});
  return approved?0:70;
}

async function main(){
  const [command,a,b]=process.argv.slice(2);
  if(command==='red')return red();
  if (command === 'maven-env') { assert(['red', 'green'].includes(a)); env(a, true); return 0; }
  if (command === 'maven-segments') return segments.measure({ home: HOME, workspace, emit, describe: file });
  if(command==='green-env'){env('green');return 0;}
  if(command==='green-maven')return maven().exit;
  if(command==='green-smoke')return (await smoke()).every(row=>row.exit===0)?0:1;
  if(command==='harvest'){harvest(a,b);return 0;}
  if(command==='publish')return publish(a,b);
  return 70;
}
main().then(code=>{process.exitCode=code;}).catch(()=>{console.error('E010_HOME_DIAGNOSTIC');process.exitCode=70;});
