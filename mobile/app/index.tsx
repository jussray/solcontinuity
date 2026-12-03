import {useState} from 'react';
import {ScrollView,View,Text,TextInput,Pressable,StyleSheet} from 'react-native';
import {sample,reviewManifest} from '../generated/mobile/core-review.js';
export default function Home(){
 const [input,setInput]=useState('');
 const [report,setReport]=useState<ReturnType<typeof reviewManifest>|null>(null);
 const change=(v:string)=>{setInput(v);setReport(null);};
 return <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
 <Text style={s.title}>Continuity review</Text>
 <Text style={s.copy}>Inspect a continuity manifest on this device. Nothing is uploaded. Results describe declared configuration, not live availability or approval.</Text>
 <TextInput accessibilityLabel="Continuity manifest JSON" multiline value={input} onChangeText={change} maxLength={32768} autoCapitalize="none" autoCorrect={false} placeholder="Paste manifest JSON" placeholderTextColor="#a6a0b9" style={s.input}/>
 <View style={s.row}><Pressable accessibilityRole="button" onPress={()=>change(sample)} style={s.button}><Text style={s.label}>Load example</Text></Pressable><Pressable accessibilityRole="button" onPress={()=>change('')} style={s.button}><Text style={s.label}>Clear</Text></Pressable></View>
 <Pressable accessibilityRole="button" onPress={()=>setReport(reviewManifest(input))} style={s.primary}><Text style={s.primaryLabel}>Review manifest</Text></Pressable>
 {report&&<View accessibilityLiveRegion="polite" style={s.panel}>{report.ok?<><Text style={s.title}>{report.score}/100</Text><Text style={s.copy}>{report.passedChecks} of {report.totalChecks} configuration checks passed. Offline assessment only.</Text>{report.findings.map(f=><View key={f.id} style={s.finding}><Text style={s.label}>{f.severity.toUpperCase()} · {f.title}</Text><Text style={s.copy}>{f.recommendation}</Text></View>)}</>:<Text style={s.copy}>{report.message}</Text>}</View>}
 </ScrollView>;
}
const s=StyleSheet.create({page:{padding:22,gap:16},title:{fontSize:28,fontWeight:'700',color:'#fff3d4'},copy:{fontSize:16,lineHeight:24,color:'#d6cce7'},input:{minHeight:180,textAlignVertical:'top',padding:12,borderWidth:1,borderColor:'#625780',borderRadius:12,color:'#fff',fontSize:14},row:{flexDirection:'row',gap:10},button:{borderWidth:1,borderColor:'#776a90',padding:12,borderRadius:12},label:{color:'#fff3d4',fontSize:16,fontWeight:'600'},primary:{backgroundColor:'#eec582',padding:15,borderRadius:12},primaryLabel:{color:'#20162b',fontWeight:'700',fontSize:16,textAlign:'center'},panel:{backgroundColor:'#211a36',padding:16,borderRadius:12,gap:12},finding:{borderTopWidth:1,borderColor:'#554b70',paddingTop:12,gap:6}});
