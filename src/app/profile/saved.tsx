import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SymbolView } from '@/components/symbol-view';

import { Pressable } from '@/components/analytics-controls';
import { ClayBoxFill, useClayBox } from '@/components/clay';
import { SharedFolders } from '@/components/folder-together';
import { WebshopComparisonSheet } from '@/components/business-webshop';
import { GlingLoader } from '@/components/gling-loader';
import { LoginPanel } from '@/components/login-panel';
import { SavedFolderSheet, SavedItemCard, SavedLibraryButton, SavedNoteSheet, type SavedFolderEditor } from '@/components/saved-library';
import { ShareCardSheet } from '@/components/share-card';
import { StateCard } from '@/components/state-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ControlStyles, IconSize } from '@/constants/design-system';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useContentVisibility } from '@/hooks/use-content-visibility';
import { useLanguage } from '@/hooks/use-language';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { getCityPlaces } from '@/lib/city-places';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import {
  deleteSavedFolder, loadSavedFolders, loadSavedItems, saveSavedFolder,
  setSavedItem, setSavedItemFolders, setSavedNote, type FolderVisibility, type SavedFilter, type SavedFolder, type SavedItem, type SavedPage,
} from '@/lib/saved-items';
import { savedListPlaces } from '@/lib/share-card';
import { supabase } from '@/lib/supabase';
import { loadPublicWebshop } from '@/lib/webshops';

type SavedEditor = SavedFolderEditor | { kind: 'note'; item: SavedItem };
type SavedReadOperation = { active: boolean; reading: boolean; accountId: string; key: string; visibility: ReturnType<typeof useContentVisibility> };

export default function SavedScreen() {
  const auth = useAuth(), theme = useTheme(), clayBox = useClayBox(), router = useRouter(), hidden = useContentVisibility(), focused = useIsFocused();
  const { language } = useLanguage(), { play } = useInteractionFeedback(), ko = language === 'ko';
  // The profile's '저장한 곳' count and tile open this list already narrowed to places.
  const { filter: initialFilter } = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<SavedFilter>(initialFilter === 'places' ? 'places' : 'all'), [folderId, setFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState(''), [query, setQuery] = useState(''), [revision, setRevision] = useState(0);
  const [sharingList, setSharingList] = useState(false);
  const pendingSearch = search.trim() !== query;
  const key = JSON.stringify([auth.isAuthLoading ? 'loading' : auth.isAuthed ? auth.me.id : 'guest', filter, folderId, query]);
  const [result, setResult] = useState<{ key: string; visibility: typeof hidden; operation: SavedReadOperation; page: SavedPage | null; folders: SavedFolder[]; failed: boolean; appendFailed: boolean } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null), [mutationKey, setMutationKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ key: string; text: string } | null>(null);
  const [editor, setEditor] = useState<{ key: string; visibility: typeof hidden; value: SavedEditor } | null>(null);
  const [offer, setOffer] = useState<{ key: string; visibility: typeof hidden; name: string; shop: NonNullable<Awaited<ReturnType<typeof loadPublicWebshop>>> } | null>(null);
  const request = useRef<SavedReadOperation | null>(null);
  const mutation = useRef<object | null>(null), comparing = useRef<object | null>(null);
  const [compareKey, setCompareKey] = useState<string | null>(null);
  const current = !pendingSearch && result?.key === key && result.visibility === hidden ? result : null;
  const page = current?.page, folders = current?.folders ?? [], loading = busyKey === key || !current;
  const rows = (page?.items ?? []).filter(item => item.target.kind === 'post' ? !hidden('post', item.target.id) : item.target.kind !== 'user' || !hidden('user', item.target.id));
  const busy = mutationKey !== null;
  const editingItem = editor?.value.kind === 'item' || editor?.value.kind === 'note' ? editor.value.item : editor?.value.kind === 'create' ? editor.value.returnItem : null;
  const activeEditor = !pendingSearch && editor?.key === key && editor.visibility === hidden
    && (!editingItem || rows.some(item => item.key === editingItem.key)) ? editor.value : null;
  const error = message?.key === key ? message.text : null;

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const [scope, setScope] = useState({ key, visibility: hidden });
  if (scope.key !== key || scope.visibility !== hidden) {
    setScope({ key, visibility: hidden }); setEditor(null); setOffer(null); setMessage(null);
  }
  // Invalidate at commit, before passive focus cleanup or an old handler can dispatch.
  useLayoutEffect(() => {
    const invalidate = () => { if (request.current) request.current.active = false; };
    invalidate(); return invalidate;
  }, [key, hidden, pendingSearch, focused, revision]);
  const readPage = useCallback((cursor: SavedPage['nextCursor'] = null) => loadSavedItems(supabase, { filter, query, folderId, cursor }), [filter, query, folderId]);
  useFocusEffect(useCallback(() => {
    if (!auth.isAuthed || auth.isAuthLoading || pendingSearch || !focused) return;
    const operation = { active: true, reading: true, accountId: auth.me.id, key, visibility: hidden };
    request.current = operation; setBusyKey(key);
    void Promise.all([readPage(), loadSavedFolders(supabase)]).then(([page, folders]) => {
      if (operation.active) setResult({ key, visibility: hidden, operation, page, folders, failed: false, appendFailed: false });
    }).catch(() => {
      if (operation.active) setResult(previous => ({ key, visibility: hidden, operation,
        page: previous?.key === key && previous.visibility === hidden ? previous.page : null,
        folders: previous?.key === key && previous.visibility === hidden ? previous.folders : [], failed: true, appendFailed: false }));
    }).finally(() => { operation.reading = false; if (operation.active) setBusyKey(null); });
    return () => { operation.active = false; };
  // Refresh retries this exact account, query, folder and visibility scope.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.isAuthed, auth.isAuthLoading, key, hidden, pendingSearch, focused, readPage, revision]));

  function activeOperation() {
    const operation = current?.operation;
    return auth.isAuthed && !auth.isAuthLoading && focused && !pendingSearch && operation?.active
      && operation.accountId === auth.me.id && operation.key === key && operation.visibility === hidden
      && request.current === operation ? operation : null;
  }
  const closeTransient = () => { setEditor(null); setOffer(null); setMessage(null); };
  const reload = () => { if (!busy) setRevision(value => value + 1); };
  async function more() {
    const operation = activeOperation();
    if (!operation || !page?.hasMore || !page.nextCursor || loading || busy || operation.reading || !operation.active) return;
    operation.reading = true; setBusyKey(key);
    try {
      const next = await readPage(page.nextCursor);
      if (!operation.active) return;
      setResult(previous => previous?.key === key && previous.visibility === hidden && previous.page ? { ...previous,
        page: { ...next, items: [...new Map([...previous.page.items, ...next.items].map(item => [item.key, item])).values()] }, failed: false, appendFailed: false } : previous);
    } catch {
      if (operation.active) { setResult(previous => previous?.key === key ? { ...previous, failed: true, appendFailed: true } : previous); play('warning'); }
    } finally { operation.reading = false; if (operation.active) setBusyKey(null); }
  }
  const retry = () => { if (current?.appendFailed) void more(); else reload(); };
  const update = (change: (page: SavedPage) => SavedPage, nextFolders?: (folders: SavedFolder[]) => SavedFolder[]) => {
    setResult(previous => previous?.key === key && previous.visibility === hidden ? { ...previous,
      page: previous.page ? change(previous.page) : null, folders: nextFolders ? nextFolders(previous.folders) : previous.folders } : previous);
  };
  // cheer=false: unsaving keeps only the press tick, like the save button elsewhere (owner 2026-11-08).
  async function perform(work: (operation: SavedReadOperation) => Promise<void>, failure: string, cheer = true) {
    const operation = activeOperation();
    if (!operation || mutation.current || operation.reading) return;
    const task = {}; mutation.current = task; setMutationKey(key); setMessage(null);
    // A verified write may update only the read scope that started it.
    const isCurrent = () => operation.active && request.current === operation;
    try {
      await work(operation);
      if (isCurrent()) { if (cheer) play('success'); }
      else if (request.current?.active && request.current.accountId === operation.accountId) setRevision(value => value + 1);
    }
    catch { if (isCurrent()) { setMessage({ key, text: failure }); play('warning'); } }
    finally { if (mutation.current === task) { mutation.current = null; setMutationKey(null); } }
  }
  const remove = (item: SavedItem) => {
    void perform(async operation => {
      await setSavedItem(supabase, item.target, false);
      if (operation.active && request.current === operation) update(page => ({ ...page, items: page.items.filter(row => row.key !== item.key) }));
    }, ko ? '저장을 해제하지 못했어요. 항목은 그대로 남아 있어요. 다시 눌러주세요.' : 'Couldn’t remove this item. It’s still saved. Try again.', false);
  };
  const saveFolder = (name: string, visibility: FolderVisibility, description: string | null) => {
    if (!activeEditor || !['create', 'rename'].includes(activeEditor.kind)) return;
    const editing = activeEditor;
    void perform(async operation => {
      const folder = await saveSavedFolder(supabase, editing.kind === 'rename' ? editing.folder.id : null, name, visibility, description);
      if (!operation.active || request.current !== operation) return;
      update(page => page, folders => editing.kind === 'rename' ? folders.map(row => row.id === folder.id ? folder : row) : [...folders, folder]);
      setEditor(editing.kind === 'create' && editing.returnItem ? { key, visibility: hidden, value: { kind: 'item', item: { ...editing.returnItem, folderIds: [...editing.returnItem.folderIds, folder.id] } } } : null);
    }, ko ? '폴더를 저장하지 못했어요. 이름을 확인하고 다시 시도해 주세요.' : 'Couldn’t save the folder. Check the name and try again.');
  };
  const deleteFolder = () => {
    if (activeEditor?.kind !== 'delete') return;
    const id = activeEditor.folder.id;
    return perform(async operation => {
      await deleteSavedFolder(supabase, id);
      if (!operation.active || request.current !== operation) return;
      update(page => ({ ...page, items: page.items.map(item => ({ ...item, folderIds: item.folderIds.filter(folder => folder !== id) })) }), folders => folders.filter(folder => folder.id !== id));
      setEditor(null);
      if (folderId === id) setFolderId(null);
    }, ko ? '폴더를 삭제하지 못했어요. 저장한 항목과 폴더는 유지돼요.' : 'Couldn’t delete the folder. Your folder and saved items are unchanged.');
  };
  const assign = (ids: string[]) => {
    if (activeEditor?.kind !== 'item') return;
    const item = activeEditor.item;
    void perform(async operation => {
      await setSavedItemFolders(supabase, item.target, ids);
      if (!operation.active || request.current !== operation) return;
      update(page => ({ ...page, items: page.items.filter(row => row.key !== item.key || !folderId || ids.includes(folderId)).map(row => row.key === item.key ? { ...row, folderIds: ids } : row) }));
      setEditor(null);
    }, ko ? '폴더 정리를 저장하지 못했어요. 전에 정리한 대로 남아 있어요. 다시 시도해 주세요.' : 'Couldn’t save folder changes. Your items stay where they were. Try again.');
  };
  const saveNote = (note: string | null) => {
    if (activeEditor?.kind !== 'note') return;
    const item = activeEditor.item;
    void perform(async operation => {
      const saved = await setSavedNote(supabase, item.target, note);
      if (!operation.active || request.current !== operation) return;
      update(page => ({ ...page, items: page.items.map(row => row.key === item.key ? { ...row, note: saved } : row) }));
      setEditor(null);
    }, ko ? '메모를 저장하지 못했어요. 다시 시도해 주세요.' : 'Couldn’t save the memo. Try again.');
  };
  async function compare(item: SavedItem) {
    const operation = activeOperation();
    if (!operation || comparing.current || !operation.active || item.target.kind !== 'merchant') return;
    const task = {}; comparing.current = task; setCompareKey(item.key); setMessage(null);
    try {
      const shop = await loadPublicWebshop(supabase, item.target.id);
      if (!operation.active || request.current !== operation) return;
      if (!shop) throw new Error('UNAVAILABLE');
      setOffer({ key, visibility: hidden, name: item.title, shop });
    } catch {
      if (operation.active && request.current === operation) { setMessage({ key, text: ko ? '지금은 배달/픽업 가격을 확인할 수 없어요. 잠시 후 다시 시도해주세요.' : 'Can’t check delivery and pickup prices right now. Try again in a moment.' }); play('warning'); }
    } finally { if (comparing.current === task) { comparing.current = null; setCompareKey(null); } }
  }
  function open(item: SavedItem) {
    const id = item.target.id;
    if (item.target.kind === 'merchant') router.push({ pathname: '/company/[id]', params: { id } });
    else if (item.target.kind === 'place') router.push({ pathname: '/places/[id]', params: { id, cityId: item.target.cityId! } });
    else if (item.target.kind === 'user') router.push({ pathname: '/user/[id]', params: { id } });
    // Posts open through the PostZoomLink around the card's open row.
  }
  if (!auth.isAuthed) return <LoginPanel reason={ko ? '저장한 항목을 보려면 로그인해 주세요.' : 'Sign in to see your saved items.'} onApple={auth.signInApple} onKakao={auth.signInKakao} onGoogle={auth.signInGoogle} onDevLogin={auth.signInDev} loading={auth.isAuthLoading} error={auth.authError} />;
  const selectedFolder = folders.find(folder => folder.id === folderId);
  const emptyKind: Record<SavedFilter, string> = ko
    ? { all: '아직 저장한 항목이 없어요', places: '저장한 장소·비즈니스가 없어요', posts: '저장한 글·모임이 없어요', jobs: '저장한 채용 정보가 없어요', users: '저장한 사람이 없어요' }
    : { all: 'No saved items here yet', places: 'No saved places or businesses', posts: 'No saved posts or meetups', jobs: 'No saved jobs', users: 'No saved people' };
  const filters: [SavedFilter, string][] = [['all', ko ? '전체' : 'All'], ['places', ko ? '장소·비즈니스' : 'Places & businesses'], ['posts', ko ? '글·모임' : 'Posts & meetups'], ['jobs', ko ? '채용' : 'Jobs'], ['users', ko ? '사람' : 'People']];
  return <ThemedView style={styles.root}><SafeAreaView edges={['bottom']} style={styles.safeArea}>
    <FlatList<SavedItem> data={rows} keyExtractor={item => item.key} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
      refreshing={loading && !busy} onRefresh={reload}
      ListHeaderComponent={<View style={styles.header}>
        <View style={styles.intro}><ThemedText type="section">{ko ? '다시 보고 싶은 것들' : 'Worth coming back to'}</ThemedText>
          <ThemedText type="supporting" themeColor="textSecondary">{ko ? '저장한 장소와 친구에게 보이게 둔 폴더는 친구도 볼 수 있어요. 설정에서 한 번에 끌 수 있고, 나머지는 나만 봐요.' : 'Friends can see your saved places and the folders you share with them. Turn it all off in Settings. Everything else stays private.'}</ThemedText></View>
        {/* Owner 2026-11-04 "가져오기: 검색창 위 한 줄로": its own row, so it never reads as a folder. */}
        <Pressable analyticsId="saved.import" accessibilityRole="button" accessibilityLabel={ko ? '다른 앱에서 가져오기' : 'Import from other apps'} disabled={busy}
          onPress={() => { play('selection'); closeTransient(); router.push('/profile/import'); }}
          style={({ pressed }) => [styles.import, clayBox ? { borderColor: 'transparent', backgroundColor: 'transparent', overflow: 'visible', opacity: busy ? 0.6 : pressed ? 0.8 : 1 } : { borderColor: theme.line, backgroundColor: pressed ? theme.backgroundSelected : theme.card, opacity: busy ? 0.6 : 1 }]}>
          {clayBox && <ClayBoxFill kind="tile" />}
          <SymbolView name={{ ios: 'square.and.arrow.down', android: 'download', web: 'download' }} size={IconSize.toolbar} tintColor={theme.accent} accessible={false} />
          <View style={styles.importText}><ThemedText type="menu">{ko ? '다른 앱에서 가져오기' : 'Import from other apps'}</ThemedText>
            <ThemedText type="supporting" themeColor="textSecondary" numberOfLines={1}>{ko ? '구글맵 목록 · 인스타 릴스 · 메모' : 'Google Maps lists · Instagram reels · notes'}</ThemedText></View>
          <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={IconSize.chevron} tintColor={theme.textSecondary} accessible={false} />
        </Pressable>
        <View style={[ControlStyles.field, styles.search, { borderColor: theme.line, backgroundColor: theme.card }]}>
          <TextInput value={search} maxLength={120} editable={!busy} accessibilityLabel={ko ? '저장한 항목 검색' : 'Search saved items'} placeholder={ko ? '저장한 항목 검색' : 'Search saved items'} placeholderTextColor={theme.textSecondary}
            style={[styles.input, { color: theme.text }]} returnKeyType="search" onChangeText={value => { closeTransient(); setSearch(value); }} onSubmitEditing={() => { play('selection'); setQuery(search.trim()); }} />
          {!!search && <Pressable analyticsId="saved.search.clear" accessibilityRole="button" accessibilityLabel={ko ? '검색어 지우기' : 'Clear search'} disabled={busy} style={ControlStyles.icon} onPress={() => { play('selection'); closeTransient(); setSearch(''); setQuery(''); }}><ThemedText accessible={false}>×</ThemedText></Pressable>}
        </View>
        {/* QA A-saved-01: kinds and folders share one sideways line, so the first saved items show without scrolling.
            Tapping the chosen folder again goes back to everything saved. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.chipLine} contentContainerStyle={styles.chips}
          accessibilityLabel={ko ? '종류와 폴더' : 'Kinds and folders'}>
          {filters.map(([kind, label]) => <SavedLibraryButton key={kind} analyticsId={`saved.filter.${kind}`} label={label} selected={filter === kind} disabled={busy} onPress={() => { closeTransient(); setFilter(kind); }} />)}
          <View style={[styles.chipDivider, { backgroundColor: theme.line }]} />
          {folders.map(folder => <SavedLibraryButton key={folder.id} analyticsId={folderId === folder.id ? 'saved.folder.all' : 'saved.folder.select'} testID={`saved.folder.${folder.id}`} label={folder.name} selected={folderId === folder.id} disabled={busy}
            onPress={() => { closeTransient(); setFolderId(folderId === folder.id ? null : folder.id); }} />)}
          <SavedLibraryButton analyticsId="saved.folder.new" label={ko ? '+ 새 폴더' : '+ New folder'} disabled={busy || loading} onPress={() => { closeTransient(); setEditor({ key, visibility: hidden, value: { kind: 'create' } }); }} />
        </ScrollView>
          <SharedFolders disabled={busy} />
        <View style={styles.summary}><ThemedText type="supporting" themeColor="textSecondary" style={styles.summaryText}>{selectedFolder?.name ?? (ko ? '전체 저장' : 'All saved')}{selectedFolder?.visibility === 'friends' ? ko ? ' · 친구에게 보여요' : ' · Friends can see it' : selectedFolder ? ko ? ' · 나만 보기' : ' · Only you' : ''}{current && !current.failed ? ko ? ` · ${rows.length}개 표시 중` : ` · ${rows.length} shown` : ''}</ThemedText>
          {selectedFolder ? <View style={styles.wrap}>
            <SavedLibraryButton analyticsId="saved.folder.manage" label={ko ? '폴더 관리' : 'Manage folder'} disabled={busy || loading} onPress={() => { closeTransient(); setEditor({ key, visibility: hidden, value: { kind: 'rename', folder: selectedFolder } }); }} />
            {/* The folder page shows it the way friends see it: places only. */}
            <SavedLibraryButton analyticsId="saved.folder.open" label={ko ? '폴더 페이지' : 'Folder page'} disabled={busy} onPress={() => { closeTransient(); router.push({ pathname: '/profile/folder', params: { id: selectedFolder.id } }); }} />
            {/* Filters and search drop places from the list, so sharing waits until the whole folder shows. */}
            {!query && (filter === 'all' || filter === 'places') && <SavedLibraryButton analyticsId="saved.folder.share" label={ko ? '목록 공유' : 'Share list'} disabled={busy || loading} onPress={() => { closeTransient(); setSharingList(true); }} />}
          </View> : <ThemedText type="supporting" themeColor="textSecondary">{ko ? '최근 저장순' : 'Recently saved'}</ThemedText>}</View>
        {!!error && !activeEditor && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      </View>}
      ListEmptyComponent={loading ? <GlingLoader color={theme.accent} accessibilityLabel={ko ? '저장 목록 불러오는 중' : 'Loading saved items'} style={styles.state} />
        : <View style={styles.state}>{current?.failed
          ? <StateCard kind="error" title={ko ? '저장 목록을 불러오지 못했어요' : 'Couldn’t load saved items'} body={ko ? '연결을 확인하고 다시 시도해 주세요.' : 'Check your connection and try again.'}
            actionLabel={ko ? '다시 시도' : 'Try again'} onAction={retry} />
          // QA A-saved-02: an empty kind says which kind is empty and offers the whole list, instead of "nothing saved yet".
          : !query && !folderId && filter !== 'all' ? <StateCard kind="empty" title={emptyKind[filter]} body={ko ? '다른 종류는 ‘전체’에서 볼 수 있어요.' : 'Everything else you saved is under All.'}
            actionLabel={ko ? '전체 보기' : 'Show all'} onAction={() => { closeTransient(); setFilter('all'); }} analyticsId="saved.filter.all" />
          : <StateCard kind="empty" title={query ? ko ? '검색 결과가 없어요' : 'No matching saved items' : folderId ? ko ? '이 폴더는 아직 비어 있어요' : 'This folder is empty' : ko ? '아직 저장한 항목이 없어요' : 'No saved items here yet'}
            body={query ? ko ? '검색어나 폴더를 바꿔 보세요.' : 'Try another search or folder.' : folderId ? ko ? '저장한 항목의 ··· 를 누르면 이 폴더에 넣을 수 있어요.' : 'Tap ··· on any saved item to add it to this folder.' : ko ? '마음에 드는 장소, 글, 채용 정보나 사람을 저장해 보세요. 폴더 정리는 나중에 해도 돼요.' : 'Save places, posts, jobs or people. Organize them in folders whenever you like.'} />}</View>}
      ListFooterComponent={<View style={styles.footer}>
        {loading && !!rows.length && <GlingLoader color={theme.accent} accessibilityLabel={ko ? '불러오는 중' : 'Loading'} />}
        {current?.failed && !!rows.length && <><ThemedText type="supporting" accessibilityRole="alert">{ko ? '목록을 불러오지 못했어요. 앞서 불러온 항목은 그대로 있어요.' : 'Couldn’t load the list. Items you already loaded are still here.'}</ThemedText><SavedLibraryButton analyticsId="saved.retry" label={ko ? '다시 시도' : 'Try again'} disabled={busy || loading} onPress={retry} /></>}
        {page?.hasMore && !current?.failed && <SavedLibraryButton analyticsId="saved.more" label={ko ? '더 보기' : 'Load more'} disabled={busy || loading} onPress={() => void more()} />}
      </View>}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      renderItem={({ item }) => <SavedItemCard item={item} folders={folders} disabled={busy || loading} compareBusy={compareKey === item.key} onOpen={() => open(item)} onRemove={() => remove(item)}
        onOrganize={() => { setMessage(null); setEditor({ key, visibility: hidden, value: { kind: 'item', item } }); }}
        onNote={() => { setMessage(null); setEditor({ key, visibility: hidden, value: { kind: 'note', item } }); }} onCompare={item.hasWebshop && item.target.kind === 'merchant' ? () => void compare(item) : undefined} />}
    />
    {activeEditor?.kind === 'note' && <SavedNoteSheet key={`${key}:note:${activeEditor.item.key}`} item={activeEditor.item} busy={busy} error={error}
      onClose={() => { if (!busy) { setEditor(null); setMessage(null); } }} onSave={saveNote} />}
    {activeEditor && activeEditor.kind !== 'note' && <SavedFolderSheet key={`${key}:${activeEditor.kind}:${activeEditor.kind === 'item' ? activeEditor.item.key : activeEditor.kind === 'create' ? 'new' : activeEditor.folder.id}`}
      editor={activeEditor} folders={folders} busy={busy} error={error} onClose={() => { if (!busy) { setEditor(null); setMessage(null); } }} onCreate={saveFolder} onRename={saveFolder} onDelete={() => void deleteFolder()} onAssign={assign}
      onCreateForItem={ids => { if (activeEditor.kind === 'item') { setMessage(null); setEditor({ key, visibility: hidden, value: { kind: 'create', returnItem: { ...activeEditor.item, folderIds: ids } } }); } }}
      onRequestDelete={() => { if (activeEditor.kind === 'rename') { setMessage(null); setEditor({ key, visibility: hidden, value: { kind: 'delete', folder: activeEditor.folder } }); } }} />}
    {selectedFolder && sharingList && (() => { const places = savedListPlaces(rows, getCityPlaces); return <ShareCardSheet visible onClose={() => setSharingList(false)} target={{ kind: 'list', name: selectedFolder.name, places, count: page?.hasMore ? null : places.length }} />; })()}
    {!pendingSearch && offer?.key === key && offer.visibility === hidden && <WebshopComparisonSheet client={supabase} shop={offer.shop} name={offer.name} visible onClose={() => setOffer(null)} />}
  </SafeAreaView></ThemedView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center' }, safeArea: { flex: 1, width: '100%', maxWidth: MaxContentWidth },
  list: { flexGrow: 1, paddingHorizontal: Spacing.three, paddingBottom: Spacing.five }, header: { paddingTop: Spacing.three, paddingBottom: Spacing.three, gap: Spacing.three },
  intro: { gap: Spacing.one }, import: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, borderWidth: 1, borderRadius: 14, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  importText: { flex: 1, minWidth: 0, gap: 2 }, search: { flexDirection: 'row', alignItems: 'center' }, input: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 16, paddingVertical: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  // The chip line bleeds to the screen edge so a half-shown chip says there is more to swipe.
  chipLine: { marginHorizontal: -Spacing.three }, chips: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three },
  chipDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginVertical: Spacing.two },
  summary: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two }, summaryText: { flexShrink: 1 },
  separator: { height: Spacing.two }, state: { marginTop: Spacing.three }, footer: { gap: Spacing.two, paddingVertical: Spacing.three },
});
