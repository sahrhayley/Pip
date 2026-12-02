import type React from "react";

export type ConfettiBurst={id:string;x:number;y:number};
type Particle={dx:number;dy:number;rotate:number;color:string;size:number;delay:number};
const colors=["#b59bd7","#d0a9d4","#e5bd93","#9fbed8","#a5cdbd","#c3addf"];
const particles:Particle[]=Array.from({length:25},(_,i)=>{
  // Wide but contained celebration: about twice the previous reach,
  // with 25 larger pastel particles instead of 13 tiny ones.
  const angle=(-170+i*(340/24))*Math.PI/180;
  const distance=62+(i%5)*13;
  return {dx:Math.round(Math.cos(angle)*distance),dy:Math.round(Math.sin(angle)*distance-20),
    rotate:(i%2===0?1:-1)*(110+(i*37)%200),
    color:colors[i%colors.length],size:i%3===0?9:7,delay:i===24?160:(i%5)*25};
});
export default function TaskConfetti({bursts,onFinished}:{
  bursts:ConfettiBurst[];onFinished:(id:string)=>void;
}){
  if(!bursts.length)return null;
  return <div className="task-confetti-layer" aria-hidden="true">
    {bursts.map(burst=><div className="task-confetti-burst" key={burst.id}
      style={{left:burst.x,top:burst.y}}>
      {particles.map((particle,i)=><span key={i} className="task-confetti-piece"
        style={{
          "--confetti-x":particle.dx+"px",
          "--confetti-y":particle.dy+"px",
          "--confetti-rotate":particle.rotate+"deg",
          "--confetti-delay":particle.delay+"ms",
          backgroundColor:particle.color,
          width:particle.size,height:particle.size,
          borderRadius:i%3===0?"50%":"1px"
        } as React.CSSProperties}
        onAnimationEnd={i===particles.length-1?()=>onFinished(burst.id):undefined}/>)}
    </div>)}
  </div>;
}
