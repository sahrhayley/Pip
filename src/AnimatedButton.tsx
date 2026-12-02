import {Children,useState,type ButtonHTMLAttributes,type CSSProperties} from 'react';

// Adapted from Uiverse.io by marcelodolza (user-provided HTML and CSS).
// Native button semantics, stable labels, and theme-responsive sizing for Pip.
const splashPaths=[
 ['M54.1054 99.7837C54.1054 99.7837 40.0984 90.7874 26.6893 97.6362C13.2802 104.485 1.5 97.6362 1.5 97.6362',1],
 ['M285.273 99.7841C285.273 99.7841 299.28 90.7879 312.689 97.6367C326.098 104.486 340.105 95.4893 340.105 95.4893',1],
 ['M281.133 64.9917C281.133 64.9917 287.96 49.8089 302.934 48.2295C317.908 46.6501 319.712 36.5272 319.712 36.5272',.3],
 ['M281.133 138.984C281.133 138.984 287.96 154.167 302.934 155.746C317.908 157.326 319.712 167.449 319.712 167.449',.3],
 ['M230.578 57.4476C230.578 57.4476 225.785 41.5051 236.061 30.4998C246.337 19.4945 244.686 12.9998 244.686 12.9998',1],
 ['M230.578 150.528C230.578 150.528 225.785 166.471 236.061 177.476C246.337 188.481 244.686 194.976 244.686 194.976',1],
 ['M170.392 57.0278C170.392 57.0278 173.89 42.1322 169.571 29.54C165.252 16.9478 168.751 2.05227 168.751 2.05227',.3],
 ['M170.392 150.948C170.392 150.948 173.89 165.844 169.571 178.436C165.252 191.028 168.751 205.924 168.751 205.924',.3],
 ['M112.609 57.4476C112.609 57.4476 117.401 41.5051 107.125 30.4998C96.8492 19.4945 98.5 12.9998 98.5 12.9998',1],
 ['M112.609 150.528C112.609 150.528 117.401 166.471 107.125 177.476C96.8492 188.481 98.5 194.976 98.5 194.976',1],
 ['M62.2941 64.9917C62.2941 64.9917 55.4671 49.8089 40.4932 48.2295C25.5194 46.6501 23.7159 36.5272 23.7159 36.5272',.3],
 ['M62.2941 145.984C62.2941 145.984 55.4671 161.167 40.4932 162.746C25.5194 164.326 23.7159 174.449 23.7159 174.449',.3],
] as const;
export default function AnimatedButton({children,className='',onClick,...props}:ButtonHTMLAttributes<HTMLButtonElement>){
 const [press,setPress]=useState(0);
 const parts=Children.toArray(children);
 const plain=parts.every(part=>typeof part==='string'||typeof part==='number');
 const label=plain?parts.join(''):'';
 let character=0;
 return <button {...props} className={className+' pip-action-button'} onClick={event=>{setPress(n=>n+1);onClick?.(event);}}>
  <span className="pip-action-bg" aria-hidden="true"/>
  <svg key={'splash-'+press} className={'pip-action-splash'+(press?' pip-action-fired':'')} aria-hidden="true" viewBox="0 0 342 208" fill="none" preserveAspectRatio="none">
   {splashPaths.map(([d,opacity],i)=><path key={i} d={d} strokeLinecap="round" strokeWidth="3" strokeOpacity={opacity}/>)}
  </svg>
  <span className="pip-action-wrap">
   <span className="pip-action-outline" aria-hidden="true"/>
   <span className="pip-action-content">
    {plain?<><span className="pip-action-accessible">{label}</span><span key={'text-'+press+'-'+label} className={'pip-action-label'+(press?' pip-action-fired':'')} aria-hidden="true">{label.trim().split(/\s+/).map((word,i)=><span className="pip-action-word" key={i}>{Array.from(word).map((ch,j)=><span className="pip-action-char" key={j} style={{'--i':Math.min(++character,16)} as CSSProperties}>{ch}</span>)}</span>)}</span></>:children}
    <span className="pip-action-arrow" aria-hidden="true"><span/></span>
   </span>
   <svg key={'trace-'+press} className={'pip-action-path'+(press?' pip-action-fired':'')} aria-hidden="true" viewBox="0 0 221 42" fill="none" preserveAspectRatio="none"><path strokeLinecap="round" strokeWidth="2" vectorEffect="non-scaling-stroke" d="M182.674 2H203C211.837 2 219 9.16344 219 18V24C219 32.8366 211.837 40 203 40H18C9.16345 40 2 32.8366 2 24V18C2 9.16344 9.16345 2 18 2H47.8855"/></svg>
  </span>
 </button>;
}
