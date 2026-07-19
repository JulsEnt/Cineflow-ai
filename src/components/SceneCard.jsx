import { ImagePlus, Video, WandSparkles, Trash2, ChevronDown, ChevronUp, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getMedia, putMedia, removeMedia } from '../lib/db.js';

export default function SceneCard({ projectId, scene, onChange, onDelete, onGenerate, isGenerating, generationMessage, aiReady }) {
  const [expanded, setExpanded] = useState(false);
  const [media, setMedia] = useState({ image: null, video: null });
  const load = async () => setMedia({ image: await getMedia(projectId, scene.id, 'image'), video: await getMedia(projectId, scene.id, 'video') });
  useEffect(()=>{load();}, [projectId, scene.id, scene.status]);
  const attach = async (type, file) => { if (!file) return; await putMedia({ projectId, sceneId: scene.id, type, file }); await load(); };
  const clear = async(type)=>{ await removeMedia(projectId, scene.id, type); await load(); };
  const generate = async()=>{ await onGenerate(scene); await load(); };
  return <article className={`scene-card ${isGenerating?'scene-generating':''}`}>
    <div className="scene-head"><div className="scene-num">{scene.order}</div><div className="scene-main"><input className="scene-title" value={scene.title} onChange={(e)=>onChange({...scene,title:e.target.value})}/><p>{scene.narration?.slice(0, 115)}{scene.narration?.length > 115 ? '…' : ''}</p></div><button className="icon-btn" onClick={()=>setExpanded(!expanded)}>{expanded?<ChevronUp/>:<ChevronDown/>}</button></div>
    <div className="scene-chips"><span>{scene.duration}s</span><span>{scene.camera}</span><span className={`status ${scene.status}`}>{scene.status}</span></div>
    {isGenerating&&<div className="generation-line"><LoaderCircle size={15}/><span>{generationMessage || 'Generating scene…'}</span></div>}
    <div className="scene-media-row">
      <label className={`media-button ${media.image?'attached':''}`}><ImagePlus size={17}/>{media.image?'Reference image':'Add reference'}<input hidden type="file" accept="image/*" onChange={(e)=>attach('image', e.target.files[0])}/></label>
      <label className={`media-button ${media.video?'attached':''}`}><Video size={17}/>{media.video?'Clip ready':'Add clip'}<input hidden type="file" accept="video/*" onChange={(e)=>attach('video', e.target.files[0])}/></label>
      <button className="media-button ai" disabled={isGenerating} onClick={generate}>{isGenerating?<LoaderCircle className="spin" size={17}/>:<WandSparkles size={17}/>} {media.video?'Regenerate':'Generate AI'}</button>
    </div>
    {!aiReady&&!media.video&&<small className="scene-hint">Add your free Hugging Face token in Settings to activate generation.</small>}
    {expanded && <div className="scene-editor">
      <label>Narration<textarea value={scene.narration} onChange={(e)=>onChange({...scene,narration:e.target.value})}/></label>
      <label>Cinematic prompt<textarea value={scene.prompt} onChange={(e)=>onChange({...scene,prompt:e.target.value})}/></label>
      <div className="two-col"><label>Duration (seconds)<input type="number" min="5" max="10" value={scene.duration} onChange={(e)=>onChange({...scene,duration:Math.min(10,Math.max(5,Number(e.target.value)))})}/></label><label>Status<select value={scene.status} onChange={(e)=>onChange({...scene,status:e.target.value})}><option>planned</option><option>generating</option><option>ready</option><option>needs changes</option></select></label></div>
      {scene.generationError&&<div className="error-box">{scene.generationError}</div>}
      <div className="editor-actions">{media.image&&<button className="text-btn" onClick={()=>clear('image')}>Remove reference</button>}{media.video&&<button className="text-btn" onClick={()=>clear('video')}>Remove clip</button>}<button className="danger-btn" onClick={onDelete}><Trash2 size={16}/>Delete scene</button></div>
    </div>}
  </article>;
}
