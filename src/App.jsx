import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Clapperboard, Cloud, Download, Film, FolderOpen, HardDrive, Menu, Plus, Save, Settings, Sparkles, Upload, Users, WandSparkles, X, Play, Square, KeyRound } from 'lucide-react';
import Logo from './components/Logo.jsx';
import Modal from './components/Modal.jsx';
import ProjectCard from './components/ProjectCard.jsx';
import SceneCard from './components/SceneCard.jsx';
import { deleteProject, getMedia, listMedia, listProjects, putMedia, saveProject, storageEstimate } from './lib/db.js';
import { formatDuration, planScenes, totalDuration } from './lib/planner.js';
import { renderDraft } from './lib/render.js';
import { FREE_PROVIDER, generateSceneVideo } from './lib/huggingface.js';

const blankProject = () => ({
  id: crypto.randomUUID(),
  title: 'Untitled Film',
  genre: 'Mystery thriller',
  aspectRatio: '16:9',
  targetMinutes: 5,
  clipDuration: 6,
  style: 'Photorealistic Hollywood cinema',
  script: '',
  scenes: [],
  characters: [],
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || min));
}

export default function App() {
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  const [tab, setTab] = useState('story');
  const [newOpen, setNewOpen] = useState(false);
  const [draft, setDraft] = useState(blankProject());
  const [sidebar, setSidebar] = useState(false);
  const [quota, setQuota] = useState(null);
  const [toast, setToast] = useState('');
  const [rendering, setRendering] = useState(null);
  const [mediaCount, setMediaCount] = useState(0);
  const [hfToken, setHfToken] = useState(()=>localStorage.getItem('cineflow-hf-token') || '');
  const [tokenDraft, setTokenDraft] = useState(()=>localStorage.getItem('cineflow-hf-token') || '');
  const [generationMessages, setGenerationMessages] = useState({});
  const [queueActive, setQueueActive] = useState(false);
  const [queueProgress, setQueueProgress] = useState({ done: 0, total: 0 });
  const stopQueueRef = useRef(false);

  const refresh = async () => {
    setProjects(await listProjects());
    setQuota(await storageEstimate());
  };

  useEffect(()=>{ refresh(); }, []);
  useEffect(()=>{
    if (!project) return;
    listMedia(project.id).then(x=>setMediaCount(x.length));
  }, [project?.id, project?.scenes]);
  useEffect(()=>{
    if(!project) return;
    const id=setTimeout(async()=>{
      await saveProject(project);
      setProjects(await listProjects());
      setQuota(await storageEstimate());
    }, 450);
    return()=>clearTimeout(id);
  }, [project]);

  const notify=(message)=>{setToast(message);setTimeout(()=>setToast(''),2600)};
  const createProject=async()=>{
    const payload = {
      ...draft,
      title:draft.title.trim()||'Untitled Film',
      targetMinutes: clamp(draft.targetMinutes, 1, 15),
      clipDuration: clamp(draft.clipDuration, 5, 10),
    };
    const saved=await saveProject(payload);
    setNewOpen(false);
    setDraft(blankProject());
    setProject(saved);
    setTab('story');
    refresh();
  };
  const updateScene=(updated)=>setProject(p=>({...p, scenes:p.scenes.map(s=>s.id===updated.id?updated:s)}));
  const patchScene=(sceneId, patch)=>setProject(p=>({...p, scenes:p.scenes.map(s=>s.id===sceneId?{...s,...patch}:s)}));
  const removeScene=(id)=>setProject(p=>({...p, scenes:p.scenes.filter(s=>s.id!==id).map((s,i)=>({...s,order:i+1}))}));
  const generatePlan=()=>{
    const scenes=planScenes(project.script, project.targetMinutes, project.aspectRatio, project.clipDuration || 6);
    setProject({...project, targetMinutes:clamp(project.targetMinutes,1,15), clipDuration:clamp(project.clipDuration||6,5,10), scenes});
    notify(`${scenes.length} scenes planned at ${clamp(project.clipDuration||6,5,10)} seconds each`);
  };
  const exportJson=()=>{
    const blob=new Blob([JSON.stringify(project,null,2)],{type:'application/json'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=`${project.title.replace(/\W+/g,'-').toLowerCase()}-project.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const render=async()=>{
    try {
      setRendering({percent:0,scene:0,total:project.scenes.length});
      const blob=await renderDraft(project,setRendering);
      const a=document.createElement('a');
      a.href=URL.createObjectURL(blob);
      a.download=`${project.title.replace(/\W+/g,'-').toLowerCase()}-movie.webm`;
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
      notify('Movie draft rendered with available clip audio');
    } catch(e){ alert(e.message); }
    finally{setRendering(null);}
  };

  const buildPrompt = (scene) => {
    const characterBible = (project.characters || [])
      .filter(c=>c.name?.trim() || c.description?.trim())
      .map(c=>`${c.name || 'Character'}: ${c.description}`)
      .join(' | ');
    return [
      scene.prompt,
      `Overall visual direction: ${project.style}. Genre and mood: ${project.genre}.`,
      characterBible ? `Keep these characters visually identical across scenes: ${characterBible}.` : '',
      'Single continuous cinematic shot. Natural motion, coherent faces and hands, realistic physics, no subtitles, no logos, no watermark.',
    ].filter(Boolean).join(' ');
  };

  const generateOneScene = async (scene, { quiet = false } = {}) => {
    if (!hfToken.trim()) {
      setTab('settings');
      notify('Add your free Hugging Face token first');
      return false;
    }
    patchScene(scene.id, { status:'generating', generationError:'' });
    setGenerationMessages(m=>({...m,[scene.id]:'Preparing scene…'}));
    try {
      const referenceImage = await getMedia(project.id, scene.id, 'image');
      const result = await generateSceneVideo({
        token: hfToken,
        prompt: buildPrompt(scene),
        duration: clamp(scene.duration || project.clipDuration || 6, 5, 10),
        aspectRatio: project.aspectRatio,
        referenceImage,
        onProgress: message=>setGenerationMessages(m=>({...m,[scene.id]:message})),
      });
      const extension = result.blob.type.includes('webm') ? 'webm' : 'mp4';
      const file = new File([result.blob], `scene-${String(scene.order).padStart(3,'0')}.${extension}`, { type: result.blob.type || 'video/mp4' });
      await putMedia({ projectId:project.id, sceneId:scene.id, type:'video', file });
      patchScene(scene.id, { status:'ready', generationError:'', generatedWith:result.model, generatedAt:Date.now() });
      const files = await listMedia(project.id);
      setMediaCount(files.length);
      setQuota(await storageEstimate());
      if (!quiet) notify(`Scene ${scene.order} generated and saved locally`);
      return true;
    } catch (error) {
      patchScene(scene.id, { status:'needs changes', generationError:error.message });
      if (!quiet) notify(error.message);
      if (/quota|finished for today/i.test(error.message)) stopQueueRef.current = true;
      return false;
    } finally {
      setGenerationMessages(m=>{const next={...m};delete next[scene.id];return next;});
    }
  };

  const generatePendingScenes = async () => {
    if (queueActive) return;
    if (!hfToken.trim()) {
      setTab('settings');
      notify('Add your free Hugging Face token first');
      return;
    }
    const files = await listMedia(project.id);
    const readyVideoIds = new Set(files.filter(x=>x.type==='video').map(x=>x.sceneId));
    const pending = project.scenes.filter(scene=>!readyVideoIds.has(scene.id));
    if (!pending.length) { notify('Every scene already has a video clip'); return; }
    stopQueueRef.current = false;
    setQueueActive(true);
    setQueueProgress({done:0,total:pending.length});
    for (let i=0;i<pending.length;i+=1) {
      if (stopQueueRef.current) break;
      await generateOneScene(pending[i], { quiet:true });
      setQueueProgress({done:i+1,total:pending.length});
    }
    setQueueActive(false);
    notify(stopQueueRef.current ? 'Queue paused. Completed clips are safely stored.' : 'Generation queue finished');
  };

  const saveToken = () => {
    const clean = tokenDraft.trim();
    if (clean && !clean.startsWith('hf_')) {
      notify('A Hugging Face token normally begins with hf_');
      return;
    }
    if (clean) localStorage.setItem('cineflow-hf-token', clean);
    else localStorage.removeItem('cineflow-hf-token');
    setHfToken(clean);
    notify(clean ? 'Hugging Face token saved only on this device' : 'Hugging Face token removed');
  };

  const nav=[['story',Clapperboard,'Story'],['scenes',Film,'Scenes'],['characters',Users,'Characters'],['export',Download,'Export'],['settings',Settings,'Settings']];

  if (!project) return <div className="app-shell dashboard-page">
    <header className="topbar"><Logo/><button className="avatar">GE</button></header>
    <main className="dashboard">
      <section className="hero"><div><span className="eyebrow"><Sparkles size={14}/> MOBILE CINEMATIC STUDIO</span><h1>Build a complete film,<br/><em>scene by scene.</em></h1><p>Plan a story, generate 5–10 second AI scenes, preserve completed clips locally and assemble a movie of up to 15 minutes.</p><button className="primary" onClick={()=>setNewOpen(true)}><Plus size={19}/>Create new film</button></div><div className="hero-orb"><div className="orb-core"><WandSparkles size={42}/></div></div></section>
      <section className="section-head"><div><h2>Your projects</h2><p>Saved privately on this device</p></div><button className="secondary" onClick={()=>setNewOpen(true)}><Plus size={18}/>New</button></section>
      <section className="project-grid">{projects.length?projects.map(p=><ProjectCard key={p.id} project={p} onOpen={()=>setProject({...p,clipDuration:p.clipDuration||6,targetMinutes:clamp(p.targetMinutes,1,15)})} onDelete={async()=>{await deleteProject(p.id);refresh();}}/>):<div className="empty"><FolderOpen size={42}/><h3>No films yet</h3><p>Create your first cinematic project. Project data and completed clips stay on this phone.</p></div>}</section>
      <section className="local-banner"><HardDrive/><div><strong>Local-first storage</strong><span>{quota ? `${(quota.usage/1024/1024).toFixed(1)} MB used of approximately ${(quota.quota/1024/1024/1024).toFixed(1)} GB available` : 'Browser storage status unavailable'}</span></div><div className="storage-bar"><i style={{width:`${Math.min(100,quota?.percentage||0)}%`}}/></div></section>
    </main>
    {newOpen&&<Modal title="Create a cinematic project" onClose={()=>setNewOpen(false)}><div className="form-stack"><label>Project title<input value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label><label>Genre / mood<input value={draft.genre} onChange={e=>setDraft({...draft,genre:e.target.value})}/></label><div className="two-col"><label>Aspect ratio<select value={draft.aspectRatio} onChange={e=>setDraft({...draft,aspectRatio:e.target.value})}><option>16:9</option><option>9:16</option><option>1:1</option></select></label><label>Target minutes<input type="number" min="1" max="15" value={draft.targetMinutes} onChange={e=>setDraft({...draft,targetMinutes:clamp(e.target.value,1,15)})}/></label></div><label>AI clip length<select value={draft.clipDuration} onChange={e=>setDraft({...draft,clipDuration:Number(e.target.value)})}><option value="5">5 seconds</option><option value="6">6 seconds</option><option value="8">8 seconds</option><option value="10">10 seconds</option></select></label><button className="primary full" onClick={createProject}><Clapperboard size={19}/>Open studio</button></div></Modal>}
    {toast&&<div className="toast">{toast}</div>}
  </div>;

  return <div className="studio-shell">
    <aside className={sidebar?'sidebar open':'sidebar'}><div className="side-top"><Logo/><button className="icon-btn mobile-only" onClick={()=>setSidebar(false)}><X/></button></div><button className="back-projects" onClick={()=>setProject(null)}><ArrowLeft size={17}/>All projects</button><nav>{nav.map(([id,Icon,label])=><button key={id} className={tab===id?'active':''} onClick={()=>{setTab(id);setSidebar(false)}}><Icon size={19}/>{label}</button>)}</nav><div className="side-status"><Cloud size={18}/><div><strong>{hfToken?'Free AI connected':'Local mode'}</strong><span>{hfToken?'Hugging Face ZeroGPU':'Add token in Settings'}</span></div></div></aside>
    <main className="studio-main"><header className="studio-header"><button className="icon-btn mobile-only" onClick={()=>setSidebar(true)}><Menu/></button><div><h1>{project.title}</h1><span>{project.genre} · {project.aspectRatio}</span></div><button className="save-state"><Save size={16}/>Saved locally</button></header>
      <div className="studio-content">
        {tab==='story'&&<section><div className="page-title"><div><span className="eyebrow">STEP 1</span><h2>Story & direction</h2><p>Paste the complete narration or screenplay. The planner divides it into 5–10 second generation shots.</p></div></div><div className="panel"><div className="panel-grid"><label>Film title<input value={project.title} onChange={e=>setProject({...project,title:e.target.value})}/></label><label>Genre / tone<input value={project.genre} onChange={e=>setProject({...project,genre:e.target.value})}/></label><label>Visual style<input value={project.style} onChange={e=>setProject({...project,style:e.target.value})}/></label><label>Target length (maximum 15 min)<input type="number" min="1" max="15" value={project.targetMinutes} onChange={e=>setProject({...project,targetMinutes:clamp(e.target.value,1,15)})}/></label><label>Clip length<select value={project.clipDuration||6} onChange={e=>setProject({...project,clipDuration:Number(e.target.value)})}><option value="5">5 seconds</option><option value="6">6 seconds</option><option value="8">8 seconds</option><option value="10">10 seconds</option></select></label></div><label>Full script<textarea className="script-area" placeholder="Paste your full story here…" value={project.script} onChange={e=>setProject({...project,script:e.target.value})}/></label><div className="action-row"><span>{project.script.trim().split(/\s+/).filter(Boolean).length} words</span><button className="primary" disabled={!project.script.trim()} onClick={generatePlan}><WandSparkles size={18}/>{project.scenes.length?'Rebuild scene plan':'Plan cinematic scenes'}</button></div></div></section>}
        {tab==='scenes'&&<section><div className="page-title inline"><div><span className="eyebrow">STEP 2</span><h2>Scene production</h2><p>Generate one scene at a time or run the resumable queue. Completed clips remain on this phone.</p></div><div className="summary-pill"><strong>{project.scenes.length}</strong><span>scenes · {formatDuration(totalDuration(project.scenes))}</span></div></div>{project.scenes.length?<><div className="queue-panel"><div><strong>{FREE_PROVIDER.name}</strong><span>{queueActive?`${queueProgress.done}/${queueProgress.total} queue attempts completed`:`Generates ${FREE_PROVIDER.clipRange} per scene using your free daily GPU quota.`}</span></div>{queueActive?<button className="secondary" onClick={()=>{stopQueueRef.current=true}}><Square size={16}/>Stop after scene</button>:<button className="primary" onClick={generatePendingScenes}><Play size={16}/>Generate pending</button>}</div><div className="scene-list">{project.scenes.map(s=><SceneCard key={s.id} projectId={project.id} scene={s} onChange={updateScene} onDelete={()=>removeScene(s.id)} onGenerate={generateOneScene} isGenerating={Boolean(generationMessages[s.id])} generationMessage={generationMessages[s.id]} aiReady={Boolean(hfToken)}/>)}</div></>:<div className="empty"><Clapperboard size={42}/><h3>No scene plan yet</h3><p>Go to Story, paste your script and tap “Plan cinematic scenes.”</p></div>}</section>}
        {tab==='characters'&&<section><div className="page-title"><div><span className="eyebrow">STEP 3</span><h2>Character continuity</h2><p>These fixed descriptions are automatically added to every scene prompt.</p></div></div><div className="panel"><div className="character-list">{project.characters.map(c=><div className="character-row" key={c.id}><div className="character-avatar">{c.name?.[0]||'?'}</div><div><input placeholder="Character name" value={c.name} onChange={e=>setProject({...project,characters:project.characters.map(x=>x.id===c.id?{...x,name:e.target.value}:x)})}/><textarea placeholder="Age, face, hair, clothing, body type, personality and fixed visual details…" value={c.description} onChange={e=>setProject({...project,characters:project.characters.map(x=>x.id===c.id?{...x,description:e.target.value}:x)})}/></div><button className="icon-btn" onClick={()=>setProject({...project,characters:project.characters.filter(x=>x.id!==c.id)})}><X/></button></div>)}<button className="secondary full" onClick={()=>setProject({...project,characters:[...project.characters,{id:crypto.randomUUID(),name:'',description:''}]})}><Plus size={18}/>Add character</button></div></div></section>}
        {tab==='export'&&<section><div className="page-title"><div><span className="eyebrow">STEP 4</span><h2>Render & export</h2><p>Join locally stored clips in scene order. The WebM draft includes clip audio where the browser supports it.</p></div></div><div className="export-grid"><div className="export-card"><div className="export-icon"><Film/></div><h3>Local movie render</h3><p>Builds one WebM movie from available clips and reference images. Missing scenes become title cards.</p><ul><li>{project.scenes.length} planned scenes</li><li>{mediaCount} attached media files</li><li>{formatDuration(totalDuration(project.scenes))} timeline length</li></ul><button className="primary full" disabled={!project.scenes.length||!!rendering} onClick={render}>{rendering?<>{rendering.percent}% · scene {rendering.scene}/{rendering.total}</>:<><Download size={18}/>Render movie draft</>}</button>{rendering&&<div className="render-progress"><i style={{width:`${rendering.percent}%`}}/></div>}</div><div className="export-card"><div className="export-icon"><HardDrive/></div><h3>Project backup</h3><p>Downloads prompts and settings as JSON. Video files remain in this browser, so do not clear the site’s storage.</p><button className="secondary full" onClick={exportJson}><Download size={18}/>Download project JSON</button></div></div><div className="notice"><strong>Mobile rendering limit</strong><p>A full 15-minute render can exceed a phone’s memory. Render shorter tests first. The project and completed clips remain reusable even when a long render fails.</p></div></section>}
        {tab==='settings'&&<section><div className="page-title"><div><span className="eyebrow">SYSTEM</span><h2>Free generation connection</h2><p>Connect your own free Hugging Face account. The token is stored only in this browser and sent directly to Hugging Face.</p></div></div><div className="panel token-panel"><div className="token-icon"><KeyRound/></div><div><h3>{FREE_PROVIDER.name}</h3><p>Use a Hugging Face read token beginning with <code>hf_</code>. Free accounts currently receive limited daily ZeroGPU time, so a long movie must be generated gradually and resumed later.</p><label>Hugging Face token<input type="password" autoComplete="off" placeholder="hf_••••••••••••" value={tokenDraft} onChange={e=>setTokenDraft(e.target.value)}/></label><div className="token-actions"><button className="primary" onClick={saveToken}><Save size={17}/>{tokenDraft.trim()?'Save token':'Remove token'}</button><span className={`badge ${hfToken?'ok':''}`}>{hfToken?'CONNECTED':'NOT CONNECTED'}</span></div></div></div><div className="panel settings-list settings-gap"><div className="setting-row"><div><strong>AI model</strong><span>{FREE_PROVIDER.space}</span></div><span className="badge ok">FREE TIER</span></div><div className="setting-row"><div><strong>Movie limit</strong><span>Up to 15 minutes, assembled from 5–10 second clips</span></div></div><div className="setting-row"><div><strong>Storage</strong><span>IndexedDB / browser private storage</span></div><span className="badge ok">LOCAL</span></div><div className="setting-row"><div><strong>Attached media</strong><span>{mediaCount} local files in this project</span></div></div><div className="setting-row"><div><strong>Browser usage</strong><span>{quota?`${(quota.usage/1024/1024).toFixed(1)} MB of approximately ${(quota.quota/1024/1024/1024).toFixed(1)} GB`:'Unavailable'}</span></div></div></div></section>}
      </div>
    </main>{sidebar&&<div className="side-scrim" onClick={()=>setSidebar(false)}/>} {toast&&<div className="toast">{toast}</div>}
  </div>;
}
