import { Clock3, Film, MoreVertical } from 'lucide-react';
import { formatDuration, totalDuration } from '../lib/planner.js';
export default function ProjectCard({ project, onOpen, onDelete }) {
  return <article className="project-card" onClick={onOpen}>
    <div className="poster" style={{background: project.cover || undefined}}><Film size={34}/><span>{project.aspectRatio}</span></div>
    <div className="project-info"><div className="project-title-row"><h3>{project.title}</h3><button className="icon-btn" onClick={(e)=>{e.stopPropagation(); if(confirm('Delete this project and its local files?')) onDelete();}}><MoreVertical size={18}/></button></div>
      <p>{project.genre || 'Cinematic project'}</p><div className="project-meta"><span><Clock3 size={14}/>{formatDuration(totalDuration(project.scenes))}</span><span>{project.scenes?.length || 0} scenes</span></div>
    </div>
  </article>;
}
