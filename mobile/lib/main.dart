import 'dart:async';
import 'customer_workspace.dart';
import 'dart:convert';
import 'dart:math';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';
import 'package:file_picker/file_picker.dart';

// The production web and mobile clients use the same authenticated server APIs.
// Session cookies remain in memory; no local CRM database or offline submissions.
const origin = String.fromEnvironment('BI_SALES_ORIGIN', defaultValue: 'https://bi-sales.vercel.app');
class SalesApi implements SalesGateway {
  final http.Client _client = http.Client();
  String? _cookie;
  Future<dynamic> request(String path, {String method='GET', Map<String,dynamic>? data}) async {
    final base=Uri.parse(origin);
    if(base.scheme!='https'||base.host.isEmpty||base.userInfo.isNotEmpty||base.hasQuery||base.hasFragment||(base.path.isNotEmpty&&base.path!='/')){throw Exception('Configure a valid HTTPS BI Sales origin.');}
    final uri=base.replace(path:'/api$path'.split('?').first,query:Uri.parse(path).hasQuery?Uri.parse(path).query:null);
    final req=http.Request(method,uri)..followRedirects=false;
    req.headers.addAll({'Accept':'application/json','User-Agent':'BI Sales Mobile Flutter ${Platform.isAndroid?'Android':Platform.isIOS?'iPhone':Platform.operatingSystem}',if(_cookie!=null)'Cookie':_cookie!});
    if(data!=null){req.headers['Content-Type']='application/json';req.body=jsonEncode(data);}
    final streamed=await _client.send(req).timeout(const Duration(seconds:25));
    final response=await http.Response.fromStream(streamed).timeout(const Duration(seconds:25));
    final cookie=response.headers['set-cookie'];
    if(cookie!=null){final match=RegExp(r'bi_session=([a-f0-9]+)').firstMatch(cookie);_cookie=match==null?null:'bi_session=${match.group(1)}';}
    final body=jsonDecode(response.body);
    if(response.statusCode<200||response.statusCode>=300)throw Exception(body is Map?body['error']??'Request failed':'Request failed');
    return body;
  }
  void clear(){_cookie=null;}
}
void main()=>runApp(const BISales());
class BISales extends StatelessWidget {
 const BISales({super.key});
 @override Widget build(BuildContext context)=>MaterialApp(debugShowCheckedModeBanner:false,title:'BI Sales',theme:ThemeData(colorScheme:ColorScheme.fromSeed(seedColor:const Color(0xff5b21b6)),useMaterial3:true),home:const SalesDesk());
}
class SalesDesk extends StatefulWidget {const SalesDesk({super.key});@override State<SalesDesk> createState()=>_SalesDeskState();}
class _SalesDeskState extends State<SalesDesk>{
 final api=SalesApi();
 final username=TextEditingController(),password=TextEditingController(),phone=TextEditingController(),business=TextEditingController(),customer=TextEditingController(),associate=TextEditingController(),remarks=TextEditingController(),duration=TextEditingController(text:'0');
 final entryPhone=TextEditingController(),entryName=TextEditingController(),entryNotes=TextEditingController();
 Map<String,dynamic>? me,call,day;bool busy=false,allowed=false,consent=false,showEntry=false,providerChecked=false,cloudCalling=false;String? pendingFollowUp;String error='',outcome='CONNECTED',classification='';Set<String> tags={};Timer? poll;
 static const stages=['HOT','WARM','COLD','FROZEN','NEGOTIATION','SALE_PENDING','LOST'];
 static const outcomes=['CONNECTED','NO_ANSWER','BUSY','UNREACHABLE','WRONG_NUMBER','DNC','FAILED'];
 @override void dispose(){poll?.cancel();for(final c in [username,password,phone,business,customer,associate,remarks,duration,entryPhone,entryName,entryNotes]){c.dispose();}super.dispose();}
 Future<void> act(Future<void> Function() fn)async{if(busy)return;setState((){busy=true;error='';});try{await fn();}catch(e){if(mounted)setState(()=>error=e.toString().replaceFirst('Exception: ',''));}finally{if(mounted)setState(()=>busy=false);}}
 Future<void> loadDay()async{final d=await api.request('/workday');if(mounted)setState(()=>day=Map<String,dynamic>.from(d as Map));}
 Future<void> resume()async{final d=await api.request('/calls?mine_open=1');final rows=d['rows'] as List;if(rows.isEmpty){if(mounted)setState(()=>call=null);return;}final c=await api.request('/calls/${rows.first['id']}');if(!mounted)return;setState((){call=Map<String,dynamic>.from(c as Map);business.text=call?['lead']?['business']??'';customer.text=call?['customer_voice']??'';associate.text=call?['associate_voice']??'';remarks.text=call?['remarks']??'';duration.text='${call?['duration']??0}';pendingFollowUp=call?['follow_up'];providerChecked=false;outcome=call?['outcome']??'CONNECTED';classification=call?['classification']??'';try{tags=Set<String>.from(jsonDecode(call?['tags']??'[]'));}catch(_){tags={};}});}
 Future<void> login()async{await api.request('/login',method:'POST',data:{'username':username.text.trim(),'password':password.text});password.clear();final user=Map<String,dynamic>.from(await api.request('/me') as Map);if(user['role']!='ASSOCIATE'){await api.request('/logout',method:'POST',data:{});api.clear();throw Exception('The native companion currently supports associates. Managers and reviewers can use the BI Sales web portal.');}if(mounted)setState(()=>me=user);await loadDay();await resume();poll?.cancel();poll=Timer.periodic(const Duration(seconds:15),(_){if(!busy&&me!=null)loadDay().catchError((_){});});}
 Future<void> availability(String status)async{
  await api.request('/productivity/availability',method:'POST',data:{'status':status});
  if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('Availability saved: $status')));
 }
 void openCustomers(){
  Navigator.of(context).push(MaterialPageRoute(builder:(_)=>CustomerWorkspace(api:api)));
 }
 Future<void> saveCustomer()async{
  if(entryPhone.text.trim().isEmpty||entryName.text.trim().isEmpty||entryNotes.text.trim().isEmpty){throw Exception('Enter phone, client name and notes.');}
  await api.request('/leads',method:'POST',data:{'phone':entryPhone.text.trim(),'business':entryName.text.trim(),'requirement':entryNotes.text.trim(),'eligible':false});
  entryPhone.clear();entryName.clear();entryNotes.clear();
  if(mounted){setState(()=>showEntry=false);ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Customer saved to server')));}
 }
 Future<void> start()async{
  if(!allowed)throw Exception('Confirm commercial contact eligibility.');
  if(cloudCalling&&me?['exotel']==true){
   final lookup=await api.request('/workday/lookup?phone=${Uri.encodeQueryComponent(phone.text.trim())}');
   dynamic lead=lookup['lead'];
   if(lead==null){
    final created=await api.request('/leads',method:'POST',data:{
     'phone':phone.text.trim(),'business':business.text.trim().isEmpty?'Customer ${lookup['phone']}':business.text.trim(),
     'source':'Mobile calling','eligible':true,
    });
    lead={'id':created['id']};
   }
   try{
    await api.request('/calls',method:'POST',data:{'lead_id':lead['id'],'mode':'EXOTEL','record_consent':consent});
   }catch(_){
    // A provider timeout can leave an open record. Resume it before any retry.
    try{await resume();}catch(_){}
    rethrow;
   }
  }else{
   await api.request('/workday/start',method:'POST',data:{'phone':phone.text.trim(),'business':business.text.trim(),'source':'Mobile calling','contact_allowed':allowed,'record_consent':consent});
  }
  await resume();await loadDay();
 }
 Map<String,dynamic> notes()=>{'outcome':outcome,'classification':classification,'customer_voice':customer.text,'associate_voice':associate.text,'remarks':remarks.text,'tags':tags.toList(),'duration':int.tryParse(duration.text)??0,'follow_up':pendingFollowUp,'provider_checked':providerChecked,'customer_details':{'business':business.text.trim()}};
 Future<void> scheduleCall()async{
  final day=await showDatePicker(context:context,initialDate:DateTime.now(),firstDate:DateTime.now(),lastDate:DateTime.now().add(const Duration(days:365)));
  if(day==null||!mounted)return;
  final time=await showTimePicker(context:context,initialTime:const TimeOfDay(hour:10,minute:0));
  if(time==null||!mounted)return;
  final utc=DateTime.utc(day.year,day.month,day.day,time.hour,time.minute).subtract(const Duration(hours:5,minutes:30));
  setState(()=>pendingFollowUp=utc.toIso8601String());
 }
 Future<void> syncProvider()async{
  if(call==null)return;
  await saveDraft();
  await api.request('/calls/${call!['id']}/sync',method:'POST',data:{});
  await resume();
 }
 Future<void> saveDraft()async{if(call==null)return;await api.request('/calls/${call!['id']}/notes',method:'POST',data:notes());if(mounted)ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content:Text('Draft saved to server')));}
 Future<void> finish()async{if(outcome=='CONNECTED'&&(classification.isEmpty||customer.text.trim().isEmpty||associate.text.trim().isEmpty))throw Exception('Choose a classification and enter both voices.');if(outcome!='CONNECTED'&&remarks.text.trim().isEmpty)throw Exception('Enter the actual call outcome reason.');await api.request('/calls/${call!['id']}/disposition',method:'POST',data:notes());if(mounted)setState((){call=null;pendingFollowUp=null;providerChecked=false;phone.clear();business.clear();customer.clear();associate.clear();remarks.clear();duration.text='0';classification='';tags={};allowed=false;consent=false;});await loadDay();}
 Future<void> recording()async{if(call?['record_consent']!=1)throw Exception('Recording consent was not documented.');final pick=await FilePicker.platform.pickFiles(type:FileType.custom,allowedExtensions:['mp3','wav','m4a','aac','amr','3gp','ogg','webm'],withData:true);if(pick==null)return;final f=pick.files.single;final Uint8List? bytes=f.bytes;if(bytes==null||bytes.isEmpty||bytes.length>12*1024*1024)throw Exception('Choose an audio recording under 12 MB.');final type={'mp3':'audio/mpeg','wav':'audio/wav','m4a':'audio/mp4','aac':'audio/aac','amr':'audio/amr','3gp':'audio/3gpp','ogg':'audio/ogg','webm':'audio/webm'}[f.extension?.toLowerCase()];if(type==null)throw Exception('Unsupported recording');final rng=Random.secure();final upload=List.generate(16,(_)=>rng.nextInt(256).toRadixString(16).padLeft(2,'0')).join();await saveDraft();var offset=0;while(offset<bytes.length){final end=min(offset+384*1024,bytes.length);final r=await api.request('/calls/${call!['id']}/recording-chunk',method:'POST',data:{'upload_id':upload,'total':bytes.length,'offset':offset,'name':f.name,'type':type,'data':base64Encode(bytes.sublist(offset,end))});final next=(r['received'] as num).toInt();if(next<=offset||next>bytes.length)throw Exception('Upload not confirmed');offset=next;if(offset==bytes.length&&r['complete']!=true)throw Exception('Upload not finalized');}await resume();}
 Future<void> signout()async{if(call!=null)await saveDraft();await api.request('/logout',method:'POST',data:{});api.clear();poll?.cancel();if(mounted)setState((){me=null;call=null;day=null;showEntry=false;cloudCalling=false;providerChecked=false;pendingFollowUp=null;entryPhone.clear();entryName.clear();entryNotes.clear();password.clear();phone.clear();business.clear();customer.clear();associate.clear();remarks.clear();duration.text='0';classification='';tags={};allowed=false;consent=false;});}
 Widget field(TextEditingController c,String label,{bool secret=false,TextInputType? keyboard,int lines=1})=>Padding(padding:const EdgeInsets.symmetric(vertical:6),child:TextField(controller:c,obscureText:secret,keyboardType:keyboard,maxLines:lines,decoration:InputDecoration(labelText:label,border:const OutlineInputBorder())));
 Widget btn(String label,Future<void> Function() fn)=>FilledButton(onPressed:busy?null:()=>act(fn),child:Text(label));
 @override Widget build(BuildContext context){final agents=day?['agents'] as List?;final a=agents?.isNotEmpty==true?agents!.first as Map:null;final target=(a?['target']??30) as num;final connected=(a?['connected']??0) as num;return Scaffold(appBar:AppBar(title:const Text('BI Sales · Bharat Infotechs'),actions:[if(me!=null)IconButton(tooltip:'Sign out',onPressed:busy?null:()=>act(signout),icon:const Icon(Icons.logout))]),body:SafeArea(child:ListView(padding:const EdgeInsets.all(18),children:[if(busy)const LinearProgressIndicator(),if(error.isNotEmpty)Card(color:Theme.of(context).colorScheme.errorContainer,child:Padding(padding:const EdgeInsets.all(12),child:Text(error))),if(me==null)...[Text('Welcome back',style:Theme.of(context).textTheme.headlineMedium),field(username,'Username'),field(password,'Password',secret:true),btn('Sign in',login),TextButton(onPressed:()=>launchUrl(Uri.parse(origin),mode:LaunchMode.externalApplication),child:const Text('Open web portal / password recovery'))]else...[Text('Hello, ${me!['name']}',style:Theme.of(context).textTheme.headlineSmall),Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text('$connected / $target customers connected',style:Theme.of(context).textTheme.titleLarge),const SizedBox(height:10),LinearProgressIndicator(value:target>0?min(1.0,connected/target):0.0),Text('${a?['attempts']??0} documented attempts'),TextButton(onPressed:busy?null:()=>act(loadDay),child:const Text('Refresh server activity'))]))),OutlinedButton.icon(onPressed:busy?null:openCustomers,icon:const Icon(Icons.people_outline),label:const Text('Leads, follow-ups & inbox')),
 Wrap(spacing:6,children:[for(final status in ['AVAILABLE','ON_BREAK','BUSY','OFF_DUTY']) ActionChip(label:Text(status.replaceAll('_',' ')),onPressed:busy?null:()=>act(()=>availability(status)))]),
 if(call==null)...[
 OutlinedButton.icon(onPressed:busy?null:()=>setState(()=>showEntry=!showEntry),icon:const Icon(Icons.person_add),label:Text(showEntry?'Close customer entry':'Add customer data')),
 if(showEntry)Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(children:[
 field(entryPhone,'Customer phone',keyboard:TextInputType.phone),field(entryName,'Client / business name'),field(entryNotes,'Services, requirements and client notes',lines:4),
 const Text('Saved contacts require eligibility verification before calling.'),btn('Save customer',saveCustomer)
 ]))),
 if(me?['exotel']==true)SwitchListTile(value:cloudCalling,onChanged:busy?null:(v)=>setState(()=>cloudCalling=v),title:const Text('Use Exotel click-to-call')),field(phone,'Customer number',keyboard:TextInputType.phone),field(business,'Business name (if known)'),CheckboxListTile(value:allowed,onChanged:(v)=>setState(()=>allowed=v??false),title:const Text('Confirmed commercial contact eligibility')),CheckboxListTile(value:consent,onChanged:(v)=>setState(()=>consent=v??false),title:const Text('Recording permission documented')),btn(cloudCalling?'Request Exotel call':'Open call',start)]else...[Text('${call!['lead']['phone']}',style:Theme.of(context).textTheme.titleLarge),if(call!['mode']=='MANUAL')btn('Open phone dialer',()async{if(!await launchUrl(Uri(scheme:'tel',path:call!['lead']['phone'])))throw Exception('Phone dialer unavailable');})else const Text('Cloud call: use the web portal to synchronize provider status before completion.'),field(business,'Business name'),DropdownButtonFormField<String>(value:outcome,items:outcomes.map((v)=>DropdownMenuItem(value:v,child:Text(v))).toList(),onChanged:busy?null:(v)=>setState((){outcome=v!;if(outcome!='CONNECTED')classification='';}),decoration:const InputDecoration(labelText:'Actual outcome')),if(outcome=='CONNECTED')... [Wrap(spacing:7,children:stages.map((v)=>ChoiceChip(label:Text(v),selected:classification==v,onSelected:busy?null:(_)=>setState(()=>classification=v))).toList()),field(customer,'Customer voice',lines:3),field(associate,'Associate voice',lines:3)],field(remarks,'Remarks',lines:3),Wrap(spacing:7,children:['Website','E-commerce','App','CRM','POS','Budget issue','Callback','Demo'].map((v)=>FilterChip(label:Text(v),selected:tags.contains(v),onSelected:busy?null:(yes)=>setState(()=>yes?tags.add(v):tags.remove(v)))).toList()),field(duration,'Actual talk time (seconds)',keyboard:TextInputType.number),
 if(pendingFollowUp!=null)Text('Callback · ${istTime(pendingFollowUp)}'),
 OutlinedButton(onPressed:busy?null:()=>act(scheduleCall),child:const Text('Schedule callback · IST')),
 if(pendingFollowUp!=null)TextButton(onPressed:busy?null:()=>setState(()=>pendingFollowUp=null),child:const Text('Clear callback')),
 if(call!['mode']=='EXOTEL'&&call!['provider_sid']!=null)btn('Sync provider status',syncProvider),
 if(call!['provider_status']=='unknown')CheckboxListTile(value:providerChecked,onChanged:busy?null:(v)=>setState(()=>providerChecked=v??false),title:const Text('I checked the provider dashboard and the call has ended')),
 btn('Save draft to server',saveDraft),if(call!['record_consent']==1&&call!['recording_name']==null)btn('Attach call recording',recording),if(call!['mode']=='MANUAL')btn('Complete & next customer',finish),const Text('For follow-up scheduling, advanced details and audit history, use the web portal.')]]])));}
}

