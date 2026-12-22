import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';

abstract class SalesGateway {
  Future<dynamic> request(String path, {String method = 'GET', Map<String, dynamic>? data});
}

String istTime(dynamic value) {
  if (value is! String) return '—';
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return '—';
  final t = parsed.toUtc().add(const Duration(hours: 5, minutes: 30));
  String pad(int n) => n.toString().padLeft(2, '0');
  return '${t.year}-${pad(t.month)}-${pad(t.day)} ${pad(t.hour)}:${pad(t.minute)} IST';
}

class CustomerWorkspace extends StatelessWidget {
  final SalesGateway api;
  const CustomerWorkspace({super.key, required this.api});
  @override
  Widget build(BuildContext context) => DefaultTabController(
    length: 3,
    child: Scaffold(
      appBar: AppBar(
        title: const Text('Customer workspace'),
        bottom: const TabBar(tabs: [
          Tab(text: 'Leads'), Tab(text: 'Follow-ups'), Tab(text: 'Inbox')
        ]),
      ),
      body: SafeArea(child: TabBarView(children: [
        _Leads(api: api), _Followups(api: api), _Inbox(api: api)
      ])),
    ),
  );
}

class _Leads extends StatefulWidget {
  final SalesGateway api;
  const _Leads({required this.api});
  @override State<_Leads> createState() => _LeadsState();
}
class _LeadsState extends State<_Leads> {
  Timer? timer;
  String query = '', error = '';
  List<dynamic> rows = [];
  int offset = 0, total = 0, requestId = 0;
  bool loading = false;
  @override void initState() { super.initState(); load(); }
  @override void dispose() { timer?.cancel(); super.dispose(); }
  Future<void> load({int start = 0}) async {
    final id = ++requestId;
    if (!mounted) return;
    setState(() { loading = true; error = ''; });
    try {
      final data = await widget.api.request('/leads?limit=30&offset=$start&q=${Uri.encodeQueryComponent(query)}');
      if (!mounted || id != requestId) return;
      setState(() { rows = data['rows'] as List; total = (data['total'] as num).toInt(); offset = start; });
    } catch (e) {
      if (mounted && id == requestId) setState(() => error = '$e');
    } finally {
      if (mounted && id == requestId) setState(() => loading = false);
    }
  }
  Future<void> open(int id) async {
    await Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => CustomerDetails(api: widget.api, id: id),
    ));
    if (mounted) await load(start: offset);
  }
  @override Widget build(BuildContext context) => Column(children: [
    Padding(padding: const EdgeInsets.all(12), child: TextField(
      decoration: const InputDecoration(labelText: 'Search name, phone or city', prefixIcon: Icon(Icons.search), border: OutlineInputBorder()),
      onChanged: (v) {
        query = v.trim(); requestId++; timer?.cancel();
        timer = Timer(const Duration(milliseconds: 350), () => load());
      },
    )),
    if (loading) const LinearProgressIndicator(),
    if (error.isNotEmpty) Text(error),
    Expanded(child: RefreshIndicator(
      onRefresh: () => load(start: offset),
      child: ListView(physics: const AlwaysScrollableScrollPhysics(), children: [
        if (!loading && rows.isEmpty) const ListTile(title: Text('No matching customers')),
        for (final r in rows) ListTile(
          title: Text('${r['business']}'),
          subtitle: Text('${r['phone']} · ${r['status']}'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => open((r['id'] as num).toInt()),
        ),
        Padding(padding: const EdgeInsets.all(12), child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            TextButton(onPressed: !loading && offset > 0 ? () => load(start: (offset - 30).clamp(0, total).toInt()) : null, child: const Text('Previous')),
            Text('${total == 0 ? 0 : offset + 1}–${(offset + rows.length).clamp(0, total)} of $total'),
            TextButton(onPressed: !loading && offset + 30 < total ? () => load(start: offset + 30) : null, child: const Text('Next')),
          ],
        )),
      ]),
    )),
  ]);
}

class CustomerDetails extends StatefulWidget {
  final SalesGateway api;
  final int id;
  const CustomerDetails({super.key, required this.api, required this.id});
  @override State<CustomerDetails> createState() => _CustomerDetailsState();
}
class _CustomerDetailsState extends State<CustomerDetails> {
  final name = TextEditingController(), notes = TextEditingController(), tags = TextEditingController();
  Map<String, dynamic>? record;
  String error = '';
  bool busy = false, editing = false;
  @override void initState() { super.initState(); load(); }
  @override void dispose() { name.dispose(); notes.dispose(); tags.dispose(); super.dispose(); }
  Future<void> load() async {
    if (mounted) setState(() { busy = true; error = ''; });
    try {
      final data = Map<String, dynamic>.from(await widget.api.request('/leads/${widget.id}') as Map);
      if (!mounted) return;
      name.text = data['business'] ?? '';
      notes.text = data['requirement'] ?? '';
      try {
        final values = data['tags'] is String ? jsonDecode(data['tags'] as String) : data['tags'];
        tags.text = values is List ? values.join(', ') : '';
      } catch (_) { tags.clear(); }
      setState(() => record = data);
    } catch (e) { if (mounted) setState(() => error = '$e'); }
    finally { if (mounted) setState(() => busy = false); }
  }
  Future<void> save({String? followUp}) async {
    if (name.text.trim().isEmpty) { setState(() => error = 'Client name is required'); return; }
    setState(() { busy = true; error = ''; });
    try {
      await widget.api.request('/leads/${widget.id}', method: 'PATCH', data: {
        'business': name.text.trim(), 'requirement': notes.text.trim(), 'tags': tags.text,
        if (followUp != null) 'follow_up': followUp,
      });
      if (mounted) setState(() => editing = false);
      await load();
    } catch (e) { if (mounted) setState(() { error = '$e'; busy = false; }); }
  }
  Future<void> schedule() async {
    final d = await showDatePicker(context: context, initialDate: DateTime.now(), firstDate: DateTime.now().subtract(const Duration(days: 1)), lastDate: DateTime.now().add(const Duration(days: 365)));
    if (d == null || !mounted) return;
    final t = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 10, minute: 0));
    if (t == null || !mounted) return;
    // Treat the picker values as India time regardless of device timezone.
    final utc = DateTime.utc(d.year, d.month, d.day, t.hour, t.minute).subtract(const Duration(hours: 5, minutes: 30));
    await save(followUp: utc.toIso8601String());
  }
  @override Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Customer details')),
    body: ListView(padding: const EdgeInsets.all(16), children: [
      if (busy) const LinearProgressIndicator(),
      if (error.isNotEmpty) Text(error, style: TextStyle(color: Theme.of(context).colorScheme.error)),
      if (record != null) ...[
        Text('${record!['business']}', style: Theme.of(context).textTheme.headlineSmall),
        Text('${record!['phone']} · ${record!['status']}'),
        Text('Follow-up · ${istTime(record!['follow_up'])}'),
        if (!editing) ...[
          Text('${record!['requirement'] ?? ''}'),
          OutlinedButton(onPressed: busy ? null : () => setState(() => editing = true), child: const Text('Edit details')),
          OutlinedButton(onPressed: busy ? null : schedule, child: const Text('Schedule callback · IST')),
        ] else ...[
          TextField(controller: name, decoration: const InputDecoration(labelText: 'Client name')),
          TextField(controller: notes, maxLines: 5, decoration: const InputDecoration(labelText: 'Requirements and notes')),
          TextField(controller: tags, decoration: const InputDecoration(labelText: 'Tags, comma separated')),
          FilledButton(onPressed: busy ? null : () => save(), child: const Text('Save to server')),
          TextButton(onPressed: () { setState(() => editing = false); load(); }, child: const Text('Cancel')),
        ],
        const Divider(),
        Text('Call history', style: Theme.of(context).textTheme.titleMedium),
        for (final c in (record!['calls'] as List? ?? [])) ListTile(
          title: Text('${c['outcome'] ?? c['phase']} · ${c['classification'] ?? ''}'),
          subtitle: Text(istTime(c['started_at'])),
        ),
      ],
      TextButton(onPressed: busy ? null : load, child: const Text('Refresh')),
    ]),
  );
}

class _Followups extends StatefulWidget {
  final SalesGateway api;
  const _Followups({required this.api});
  @override State<_Followups> createState() => _FollowupsState();
}
class _FollowupsState extends State<_Followups> {
  String bucket = 'all', error = '';
  List<dynamic> rows = [];
  int offset = 0, total = 0, seq = 0;
  bool busy = false;
  @override void initState() { super.initState(); load(); }
  Future<void> load({int start = 0}) async {
    final id = ++seq;
    setState(() { busy = true; error = ''; });
    try {
      final d = await widget.api.request('/follow-ups?bucket=$bucket&offset=$start');
      if (!mounted || id != seq) return;
      setState(() { rows = d['rows'] as List; total = (d['total'] as num).toInt(); offset = start; });
    } catch (e) { if (mounted && id == seq) setState(() => error = '$e'); }
    finally { if (mounted && id == seq) setState(() => busy = false); }
  }
  @override Widget build(BuildContext context) => Column(children: [
    Wrap(spacing: 6, children: ['all','overdue','today','upcoming'].map((v) => ChoiceChip(
      label: Text(v), selected: bucket == v,
      onSelected: (_) { bucket = v; load(); },
    )).toList()),
    if (busy) const LinearProgressIndicator(),
    if (error.isNotEmpty) Text(error),
    Expanded(child: RefreshIndicator(onRefresh: () => load(), child: ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      children: [
        if (!busy && rows.isEmpty) const ListTile(title: Text('No callbacks in this view')),
        for (final r in rows) ListTile(
          title: Text('${r['business']}'), subtitle: Text('${istTime(r['follow_up'])} · ${r['bucket']}'),
          onTap: () async {
            await Navigator.of(context).push(MaterialPageRoute(builder: (_) => CustomerDetails(api: widget.api, id: (r['id'] as num).toInt())));
            if (mounted) await load(start: offset);
          },
        ),
        Row(mainAxisAlignment: MainAxisAlignment.spaceAround, children: [
          TextButton(onPressed: !busy && offset > 0 ? () => load(start: offset - 30) : null, child: const Text('Previous')),
          Text('${total == 0 ? 0 : offset + 1}–${(offset + rows.length).clamp(0, total)} of $total'),
          TextButton(onPressed: !busy && offset + 30 < total ? () => load(start: offset + 30) : null, child: const Text('Next')),
        ]),
      ],
    ))),
  ]);
}

class _Inbox extends StatefulWidget {
  final SalesGateway api;
  const _Inbox({required this.api});
  @override State<_Inbox> createState() => _InboxState();
}
class _InboxState extends State<_Inbox> {
  List<dynamic> rows = [];
  String error = '';
  bool busy = false;
  @override void initState() { super.initState(); load(); }
  Future<void> load({bool read = false}) async {
    setState(() { busy = true; error = ''; });
    try {
      if (read) await widget.api.request('/notifications/read', method: 'POST', data: {});
      final data = await widget.api.request('/notifications');
      if (mounted) setState(() => rows = data as List);
    } catch (e) { if (mounted) setState(() => error = '$e'); }
    finally { if (mounted) setState(() => busy = false); }
  }
  @override Widget build(BuildContext context) => Column(children: [
    TextButton(onPressed: busy ? null : () => load(read: true), child: const Text('Mark all as read')),
    if (busy) const LinearProgressIndicator(),
    if (error.isNotEmpty) Text(error),
    Expanded(child: RefreshIndicator(onRefresh: () => load(), child: ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      children: [
        if (!busy && rows.isEmpty) const ListTile(title: Text('Inbox is empty')),
        for (final r in rows) ListTile(
          leading: Icon(r['seen'] == 1 ? Icons.notifications_none : Icons.notifications_active),
          title: Text('${r['message']}'), subtitle: Text(istTime(r['created_at'])),
        ),
      ],
    ))),
  ]);
}
