import type {Row} from '../lib/domain';
import {ResponsiveContainer,AreaChart,Area,XAxis,YAxis,CartesianGrid,Tooltip,BarChart,Bar,PieChart,Pie,Cell} from 'recharts';
export function ParticipationPlot({groupData}:{groupData:Row[]}){
 return <ResponsiveContainer width="100%" height="100%"><BarChart data={groupData} barSize={30}><CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#eeeae5"/><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize:11,fill:'#7d817f'}}/><YAxis axisLine={false} tickLine={false} tick={{fontSize:11,fill:'#999'}}/><Tooltip cursor={{fill:'#fff8ef'}}/><Bar dataKey="SI" name="Participó" stackId="a" fill="#ef762e" radius={[0,0,0,0]}/><Bar dataKey="NO" name="No participó" stackId="a" fill="#e8e8e5" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer>;
}
export function ReceptionPlot({d}:{d:Row}){
 return <ResponsiveContainer width="100%" height={190}><PieChart><Pie data={[{name:'Activos registrados',value:d.activeReceived},{name:'Pendientes',value:d.pending}]} innerRadius={63} outerRadius={78} startAngle={90} endAngle={-270} paddingAngle={3} dataKey="value" stroke="none"><Cell fill="#ef762e"/><Cell fill="#f2eee8"/></Pie></PieChart></ResponsiveContainer>;
}
export function CoursesPlot({d}:{d:Row}){
 return <ResponsiveContainer width="100%" height="100%"><AreaChart data={d.trend.map((r:Row)=>({...r,courses:r.reports?r.courses:null}))}><defs><linearGradient id="courseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ef762e" stopOpacity={.2}/><stop offset="100%" stopColor="#ef762e" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#eeeae5"/><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{fontSize:11}}/><YAxis axisLine={false} tickLine={false} tick={{fontSize:11}}/><Tooltip/><Area type="monotone" dataKey="courses" name="Cursos reportados" stroke="#ef762e" strokeWidth={2.5} fill="url(#courseFill)" dot={{r:4,fill:'#ef762e',stroke:'#fff',strokeWidth:2}} connectNulls={false}/></AreaChart></ResponsiveContainer>;
}
