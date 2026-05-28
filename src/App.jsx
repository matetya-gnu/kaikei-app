import React, { useState, useEffect, useMemo } from 'react';
import { Camera, Plus, Trash2, DollarSign, Calendar, FileText, Loader2, ArrowRight, CheckCircle, Users, X, Calculator, Copy, AlertCircle, Edit, History, LogOut, UserPlus, List } from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, addDoc, deleteDoc, doc, setDoc, onSnapshot, runTransaction, query, orderBy } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyAaNmiWdoM7xbMX5CfiDAD4cCHViC8ik84",
  authDomain: "kaikei-app-6abab.firebaseapp.com",
  projectId: "kaikei-app-6abab",
  storageBucket: "kaikei-app-6abab.firebasestorage.app",
  messagingSenderId: "810778298230",
  appId: "1:810778298230:web:73ea1ab70b9f4622071c57"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// =========================

export default function App() {

  const [user, setUser] = useState(null);
  const [posts, setPosts] = useState([]);
  const [registeredUsers, setRegisteredUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isJoined, setIsJoined] = useState(() => !!localStorage.getItem("bukatsu_user_name"));

  const [currentUserName, setCurrentUserName] = useState(() => localStorage.getItem("bukatsu_user_name") || "");
  const [joinNameInput, setJoinNameInput] = useState("");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [senders, setSenders] = useState([]);
  const [receiver, setReceiver] = useState("");
  const [itemName, setItemName] = useState("");
  
  const [calcMode, setCalcMode] = useState('split');
  const [splitTotal, setSplitTotal] = useState('');
  const [eachAmount, setEachAmount] = useState('');
  const [manualAmounts, setManualAmounts] = useState({});
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [memo, setMemo] = useState('');
  const [imagePreview, setImagePreview] = useState(null);

  const [confirmModal, setConfirmModal] = useState({ isOpen:false });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [editingPostId, setEditingPostId] = useState(null);

  const [processingReceives, setProcessingReceives] = useState(new Set());

  // ===== 追加: グループ名関連 =====
  const [groupName, setGroupName] = useState('');
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupNameInput, setNewGroupNameInput] = useState('');
  const [editGroupName, setEditGroupName] = useState('');

  // ===== 追加: 履歴・複数グループ対応 =====
  const [currentGroupId, setCurrentGroupId] = useState('');
  const [joinGroupIdInput, setJoinGroupIdInput] = useState('');
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  const [currentView, setCurrentView] = useState('main');
  const [historyTab, setHistoryTab] = useState('current'); 
  const [historySearch, setHistorySearch] = useState('');
  const [historySort, setHistorySort] = useState('desc'); 

  const [groupHistory, setGroupHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('seisan_group_history')) || [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('seisan_group_history', JSON.stringify(groupHistory));
  }, [groupHistory]);

  // グループ名が変わったら履歴に自動反映
  useEffect(() => {
    if (currentGroupId && groupName) {
      setGroupHistory(prev => {
        const hasChange = prev.some(h => h.groupId === currentGroupId && h.groupName !== groupName);
        if (hasChange) {
          return prev.map(h => h.groupId === currentGroupId ? { ...h, groupName } : h);
        }
        return prev;
      });
    }
  }, [currentGroupId, groupName]);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const groupFromUrl = urlParams.get('g');
    
    const savedGroupId = localStorage.getItem('seisan_group_id');
    const savedUserName = localStorage.getItem('bukatsu_user_name');

    if (groupFromUrl) {
      setCurrentGroupId(groupFromUrl);
      if (savedGroupId === groupFromUrl && savedUserName) {
        setCurrentUserName(savedUserName);
        setIsJoined(true);
      } else {
        setIsJoined(false);
      }
    } else if (savedGroupId) {
      setCurrentGroupId(savedGroupId);
      if (savedUserName) {
        setCurrentUserName(savedUserName);
        setIsJoined(true);
      } else {
        setIsJoined(false);
      }
    }
  }, []);

  useEffect(() => {
    signInAnonymously(auth);
    const unsub = onAuthStateChanged(auth, u => {
      setUser(u);
      if (!currentGroupId) {
        setIsLoading(false);
      }
    });
    return () => unsub();
  }, [currentGroupId]);

  useEffect(() => {
    if (!user || !currentGroupId) return;

    setIsLoading(true);
    
    // グループ名の監視
    const unsubInfo = onSnapshot(doc(db, 'artifacts', currentGroupId, 'public', 'data', 'settings', 'info'), (docSnap) => {
      if (docSnap.exists()) {
        setGroupName(docSnap.data().groupName || '');
      } else {
        setGroupName('');
      }
    });

    const unsubPosts = onSnapshot(
      query(collection(db,"artifacts",currentGroupId,"public","data","posts"),orderBy("timestamp","desc")),
      snap => {
        setPosts(snap.docs.map(d => ({id:d.id,...d.data()})));
        setIsLoading(false);
      },
      (error) => {
        console.error(error);
        setIsLoading(false);
      }
    );

    const unsubUsers = onSnapshot(
      collection(db,"artifacts",currentGroupId,"public","data","users"),
      snap => setRegisteredUsers(snap.docs.map(d=>d.id))
    );

    return () => {
      unsubInfo();
      unsubPosts();
      unsubUsers();
    }
  }, [user, currentGroupId]);

  const confirmAction = (message, onConfirm, isAlertOnly = false) => {
    setConfirmModal({ isOpen: true, message, onConfirm, isAlertOnly });
  };

  const handleCreateGroupSubmit = async (e) => {
    e.preventDefault();
    if (!newGroupNameInput.trim() || !user) return;

    const newId = Math.random().toString(36).substring(2, 8);
    
    try {
      await setDoc(doc(db, 'artifacts', newId, 'public', 'data', 'settings', 'info'), {
        groupName: newGroupNameInput.trim()
      });
    } catch (err) {
      console.error("グループ作成エラー:", err);
    }

    setCurrentGroupId(newId);
    localStorage.setItem('seisan_group_id', newId);
    window.history.replaceState({}, '', `?g=${newId}`);
    setIsCreatingGroup(false);
    setNewGroupNameInput('');
  };

  const handleJoinGroup = (e) => {
    e.preventDefault();
    const id = joinGroupIdInput.trim();
    if (id) {
      setCurrentGroupId(id);
      localStorage.setItem('seisan_group_id', id);
      window.history.replaceState({}, '', `?g=${id}`);
    }
  };

  const registerNameGlobally = async (name) => {
    const normalized = name.trim().replace(/\s+/g, '');
    if (!user || !normalized || !currentGroupId) return;
    try {
      await setDoc(doc(db, 'artifacts', currentGroupId, 'public', 'data', 'users', normalized), {
        updatedAt: Date.now()
      }, { merge: true });
    } catch (error) {
      console.error("名前登録エラー:", error);
    }
  };

  const handleJoinName = async (e)=>{
    e.preventDefault();
    if(!joinNameInput) return;

    const name = joinNameInput.trim().replace(/\s+/g, '');
    setCurrentUserName(name);
    setIsJoined(true);
    localStorage.setItem("bukatsu_user_name",name);
    localStorage.setItem('seisan_group_id', currentGroupId);

    setGroupHistory(prev => {
      const existing = prev.find(h => h.groupId === currentGroupId);
      if (existing) {
        return prev.map(h => h.groupId === currentGroupId ? { ...h, userName: name, groupName: groupName || h.groupName, leftAt: null, joinedAt: Date.now() } : h);
      } else {
        return [...prev, { groupId: currentGroupId, userName: name, groupName: groupName, joinedAt: Date.now(), leftAt: null }];
      }
    });

    await registerNameGlobally(name);
  };

  const handleUpdateGroupName = async (e) => {
    e.preventDefault();
    if (!editGroupName.trim() || !user) return;

    try {
      const nextGroupName = editGroupName.trim();

      await setDoc(
        doc(db, 'artifacts', currentGroupId, 'public', 'data', 'settings', 'info'),
        {
          groupName: nextGroupName
        },
        { merge: true }
      );

      setGroupName(nextGroupName);
      setEditGroupName(nextGroupName);
      confirmAction("グループ名を変更しました", null, true);
    } catch (e) {
      console.error(e);
      confirmAction("変更に失敗しました", null, true);
    }
  };

  const handleLeaveGroup = () => {
    confirmAction("このグループから退出しますか？\n(過去の履歴タブからいつでも再入室できます)", () => {
      setGroupHistory(prev => prev.map(h => h.groupId === currentGroupId ? { ...h, leftAt: Date.now() } : h));
      localStorage.removeItem('seisan_group_id');
      localStorage.removeItem('bukatsu_user_name');
      setCurrentGroupId('');
      setCurrentUserName('');
      setIsJoined(false);
      setIsMemberModalOpen(false);
      window.history.replaceState({}, '', window.location.pathname);
    });
  };

  const goHome = () => {
    localStorage.removeItem("bukatsu_user_name");
    localStorage.removeItem("seisan_group_id");
    setCurrentUserName("");
    setCurrentGroupId("");
    setIsJoined(false);
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleInviteCopy = async () => {
    const appUrl = `${window.location.origin}${window.location.pathname}?g=${currentGroupId}`;
    const text = `${groupName ? `「${groupName}」` : '精算'}グループに招待されました！\n以下のリンクから参加してください。\n${appUrl}`;
    
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedId('invite');
        setTimeout(() => setCopiedId(null), 2000);
        return;
      } catch (e) {}
    }
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand('copy');
      setCopiedId('invite');
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {}
    document.body.removeChild(textArea);
  };

  const handleAddNewUser = async (e) => {
    e.preventDefault();
    const normalizedName = newUserName.trim().replace(/\s+/g, '');
    if (normalizedName) {
      await registerNameGlobally(normalizedName);
      setNewUserName('');
    }
  };

  const handleDeleteUser = async (name) => {
    if (!user) return;
    const usedInPosts = posts.some(p => 
      p.status !== 'completed' && ((p.senders && p.senders.includes(name)) || p.receiver === name || p.sender === name)
    );
    if (usedInPosts) {
      confirmAction(`${name}さんは未完了の精算に含まれているため削除できません。`, null, true);
      return;
    }
    confirmAction(`${name}さんを名簿から削除しますか？`, async () => {
      try {
        await deleteDoc(doc(db, 'artifacts', currentGroupId, 'public', 'data', 'users', name));
      } catch (error) {
        console.error("ユーザー削除エラー:", error);
      }
    });
  };

  const toggleSender = (name)=>{
    setSenders(prev =>
      prev.includes(name)
        ? prev.filter(n=>n!==name)
        : [...prev,name]
    );
  };

  const calculatedAmounts = useMemo(() => {
    const amounts = {};
    if (senders.length === 0) return amounts;

    if (calcMode === 'split') {
      const total = parseInt(splitTotal, 10) || 0;
      const base = Math.floor(total / senders.length);
      const remainder = total % senders.length;
      
      senders.forEach((sender, i) => {
        amounts[sender] = base + (i < remainder ? 1 : 0);
      });
    } else if (calcMode === 'each') {
      const each = parseInt(eachAmount, 10) || 0;
      senders.forEach(sender => {
        amounts[sender] = each;
      });
    } else if (calcMode === 'manual') {
      senders.forEach(sender => {
        amounts[sender] = parseInt(manualAmounts[sender], 10) || 0;
      });
    }
    return amounts;
  }, [senders, calcMode, splitTotal, eachAmount, manualAmounts]);

  const currentTotalSum = Object.values(calculatedAmounts).reduce((sum, val) => sum + val, 0);

  const processImage = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_SIZE = 800;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_SIZE) {
              height *= MAX_SIZE / width;
              width = MAX_SIZE;
            }
          } else {
            if (height > MAX_SIZE) {
              width *= MAX_SIZE / height;
              height = MAX_SIZE;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.6));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleImageChange = async (e) => {
    const file = e.target.files[0];
    if (file) {
      const base64Image = await processImage(file);
      setImagePreview(base64Image);
    }
  };

  const resetForm = () => {
    setEditingPostId(null);
    setItemName('');
    setSenders([currentUserName]); 
    setReceiver(currentUserName);
    setCalcMode('split');
    setSplitTotal('');
    setEachAmount('');
    setManualAmounts({});
    setDate(new Date().toISOString().split('T')[0]);
    setMemo('');
    setImagePreview(null);
    setIsFormOpen(false);
  };

  const openForm = ()=>{
    resetForm();
    setIsFormOpen(true);
  };

  const handleEdit = (post) => {
    setEditingPostId(post.id);
    setSenders(post.senders || (post.sender ? [post.sender] : []));
    setReceiver(post.receiver || currentUserName);
    setItemName(post.itemName || '');
    
    setCalcMode('manual');
    if (post.amounts) {
      setManualAmounts(post.amounts);
    } else if (post.sender && post.amount) {
      setManualAmounts({ [post.sender]: post.amount });
    } else {
      setManualAmounts({});
    }
    
    setDate(post.date || new Date().toISOString().split('T')[0]);
    setMemo(post.memo || '');
    setImagePreview(post.imageUrl || null);
    
    setIsFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!receiver || senders.length === 0 || !itemName || currentTotalSum === 0) return;

    if (senders.length === 1 && senders[0] === receiver) {
      confirmAction("自分のみの精算はできません。他のメンバーも選択してください。", null, true);
      return;
    }

    setIsSubmitting(true);

    try {
      const postsRef = collection(db, 'artifacts', currentGroupId, 'public', 'data', 'posts');

      const postData = {
        senders,
        amounts: calculatedAmounts,
        totalAmount: currentTotalSum,
        receiver,
        itemName,
        date,
        memo,
        imageUrl: imagePreview,
        creatorUid: user.uid,
        receivedFrom: senders.includes(receiver) ? [receiver] : [],
        status: 'active',
      };

      if (editingPostId) {
        postData.updatedAt = Date.now();

        await setDoc(
          doc(db, 'artifacts', currentGroupId, 'public', 'data', 'posts', editingPostId),
          postData,
          { merge: true }
        );
      } else {
        postData.timestamp = Date.now();
        await addDoc(postsRef, postData);
      }

      resetForm();
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReceive = async (postId, senderName) => {
    if (!user) return; 

    const processKey = `${postId}_${senderName}`;
    setProcessingReceives(prev => new Set(prev).add(processKey));
    
    const postRef = doc(db, 'artifacts', currentGroupId, 'public', 'data', 'posts', postId);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(postRef);
        if (!snap.exists()) return;
        
        const data = snap.data();
        if (data.receiver !== currentUserName) throw new Error("受取操作は「貰う人」本人のみ可能です");
        
        const postSenders = Array.isArray(data.senders) ? data.senders : [];
        if (!postSenders.includes(senderName)) throw new Error("不正な送信者です");

        const received = new Set(Array.isArray(data.receivedFrom) ? data.receivedFrom : []);
        received.add(senderName);

        if (postSenders.length > 0 && received.size >= postSenders.length) {
          tx.update(postRef, { receivedFrom: Array.from(received), status: 'completed', completedAt: Date.now() });
        } else {
          tx.update(postRef, { receivedFrom: Array.from(received) });
        }
      });
    } catch (error) {
      console.error("受取処理エラー:", error);
      confirmAction(error?.message || '受取処理に失敗しました。', null, true);
    } finally {
      setProcessingReceives(prev => { const next = new Set(prev); next.delete(processKey); return next; });
    }
  };

  const handleDelete = async (id) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'artifacts', currentGroupId, 'public', 'data', 'posts', id));
    } catch (error) {
      console.error("削除エラー:", error);
    }
  };

  const handleShare = async (post) => {
    const appUrl = `${window.location.origin}${window.location.pathname}?g=${currentGroupId}`; 
    let sendersText = '';
    if (post.senders && post.amounts) {
      post.senders.forEach(s => { sendersText += `\n・${s}: ¥${Number(post.amounts[s] ?? 0).toLocaleString()}`; });
    } else {
      sendersText = `\n・${post.sender || (post.senders && post.senders.join('、')) || '不明'}: ¥${Number(post.amount ?? 0).toLocaleString()}`;
    }
    const displayTotal = post.amounts ? Object.values(post.amounts).reduce((sum, v) => sum + Number(v ?? 0), 0) : Number(post.totalAmount ?? post.amount ?? 0);
    const totalText = `合計金額: ¥${displayTotal.toLocaleString()}`;
    const text = `【精算のお願い】\n項目: ${post.itemName}\n${totalText}\n貰う人: ${post.receiver}\n内訳:${sendersText}\n支払日: ${post.date}\n${post.memo ? `メモ: ${post.memo}\n` : ''}\n確認はこちら: ${appUrl}`;

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedId(post.id);
        setTimeout(() => setCopiedId(null), 2000);
        return;
      } catch (e) {}
    }
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand('copy');
      setCopiedId(post.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {}
    document.body.removeChild(textArea);
  };

  if(isLoading){
    return <div className="min-h-screen bg-gray-50 flex justify-center items-center"><Loader2 className="w-8 h-8 text-blue-500 animate-spin"/></div>
  }

  // ===== 履歴画面 =====
  if (currentView === 'history') {
    const filteredHistory = groupHistory
      .filter(h => {
        if (historyTab === 'current') return h.leftAt === null;
        if (historyTab === 'past') return h.leftAt !== null;
        return true;
      })
      .filter(h => {
        const query = historySearch.toLowerCase();
        return h.groupId.toLowerCase().includes(query) || (h.groupName && h.groupName.toLowerCase().includes(query));
      })
      .sort((a, b) => {
        if (historySort === 'desc') return b.joinedAt - a.joinedAt;
        return a.joinedAt - b.joinedAt;
      });

    return (
      <div className="min-h-screen bg-gray-50 text-gray-800 font-sans pb-20">
        <header className="bg-blue-600 text-white p-4 shadow-md sticky top-0 z-10 flex justify-between items-center">
          <h1 className="text-lg font-bold flex items-center gap-2">
            <List className="w-5 h-5" />
            グループ履歴
          </h1>
          <button 
            onClick={() => {
              if (currentGroupId && isJoined) setCurrentView('main');
              else setCurrentView('main');
            }} 
            className="text-sm bg-white text-blue-600 px-3 py-1.5 rounded font-bold shadow-sm"
          >
            閉じる
          </button>
        </header>

        <main className="max-w-md mx-auto p-4 space-y-4">
          <div className="bg-gray-100/80 rounded-xl p-1 flex">
            <button onClick={() => setHistoryTab('current')} className={`flex-1 py-2 text-sm font-bold rounded-lg transition ${historyTab === 'current' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}>現在参加中</button>
            <button onClick={() => setHistoryTab('past')} className={`flex-1 py-2 text-sm font-bold rounded-lg transition ${historyTab === 'past' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}>退会済み</button>
          </div>

          <div className="flex gap-2">
            <input 
              type="text" 
              placeholder="グループ名やIDで検索" 
              value={historySearch} 
              onChange={e => setHistorySearch(e.target.value)} 
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm" 
            />
            <select value={historySort} onChange={e => setHistorySort(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white outline-none">
              <option value="desc">新しい順</option>
              <option value="asc">古い順</option>
            </select>
          </div>

          <div className="space-y-3">
            {filteredHistory.length === 0 ? (
              <div className="text-center py-10 bg-white rounded-xl border border-gray-100 text-gray-400 text-sm">
                該当する履歴がありません
              </div>
            ) : (
              filteredHistory.map(h => (
                <div key={h.groupId} className={`bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex items-center justify-between transition-opacity ${h.leftAt ? 'opacity-50 hover:opacity-80' : ''}`}>
                  <div>
                    <div className="font-bold text-lg text-gray-800">{h.groupName || '名称未設定'}</div>
                    <div className="text-xs text-gray-400 font-mono mt-0.5">ID: {h.groupId}</div>
                    <div className="text-xs text-gray-500 mt-1">使用した名前: <span className="font-bold text-gray-700">{h.userName}</span></div>
                    <div className="text-[10px] text-gray-400 mt-0.5">参加日: {new Date(h.joinedAt).toLocaleDateString()}</div>
                  </div>
                  <button 
                    onClick={() => {
                      setCurrentGroupId(h.groupId);
                      setCurrentUserName(h.userName);
                      setIsJoined(true);
                      localStorage.setItem('seisan_group_id', h.groupId);
                      localStorage.setItem('bukatsu_user_name', h.userName);
                      
                      setGroupHistory(prev => prev.map(item => item.groupId === h.groupId ? { ...item, leftAt: null, joinedAt: Date.now() } : item));
                      setCurrentView('main');
                      
                      window.history.replaceState({}, '', `?g=${h.groupId}`);
                    }}
                    className="bg-blue-50 border border-blue-200 text-blue-700 px-4 py-2 rounded-lg font-bold text-sm hover:bg-blue-100 transition shrink-0 ml-4"
                  >
                    {h.leftAt ? '再参加' : '開く'}
                  </button>
                </div>
              ))
            )}
          </div>
        </main>
      </div>
    );
  }

  // ===== グループ未選択画面 =====
  if (!currentGroupId) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4 relative">
        <div className="bg-white p-8 rounded-xl shadow-md w-full max-w-sm border border-gray-100">
          <div className="text-center mb-8">
            <Calculator className="w-12 h-12 text-blue-600 mx-auto mb-3" />
            <h1 className="text-2xl font-bold text-gray-800 leading-tight">かんたん<br/>精算掲示板</h1>
          </div>

          {!isCreatingGroup ? (
            <button
              onClick={() => setIsCreatingGroup(true)}
              className="w-full py-4 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition shadow-sm mb-6 flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              新しくグループを作成する
            </button>
          ) : (
            <form onSubmit={handleCreateGroupSubmit} className="space-y-3 mb-6 bg-gray-50 p-4 rounded-xl border border-gray-200">
              <p className="text-sm font-bold text-gray-700">新しいグループの名前</p>
              <input
                type="text"
                required
                value={newGroupNameInput}
                onChange={(e) => setNewGroupNameInput(e.target.value)}
                placeholder="例: スキー部、〇〇旅行"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-center"
              />
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setIsCreatingGroup(false)} className="flex-1 py-3 bg-gray-300 text-gray-700 rounded-lg font-bold hover:bg-gray-400 transition">
                  キャンセル
                </button>
                <button type="submit" className="flex-1 py-3 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 transition shadow-sm">
                  作成
                </button>
              </div>
            </form>
          )}

          <div className="relative flex items-center py-4 mb-2">
            <div className="flex-grow border-t border-gray-200"></div>
            <span className="flex-shrink-0 mx-4 text-gray-400 text-sm font-medium">または</span>
            <div className="flex-grow border-t border-gray-200"></div>
          </div>
          <form onSubmit={handleJoinGroup} className="space-y-3">
            <p className="text-sm font-bold text-gray-600">既存のグループに参加</p>
            <input
              type="text"
              required
              value={joinGroupIdInput}
              onChange={(e) => setJoinGroupIdInput(e.target.value)}
              placeholder="合言葉（グループID）"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-center text-lg bg-gray-50 font-mono tracking-wider"
            />
            <button
              type="submit"
              className="w-full py-3 bg-gray-800 text-white rounded-lg font-bold hover:bg-gray-900 transition shadow-sm"
            >
              参加する
            </button>
          </form>
        </div>

        <div className="w-full max-w-sm mt-6">
          <button 
            onClick={() => setCurrentView('history')}
            className="w-full py-4 bg-white border border-gray-200 text-gray-600 rounded-xl font-bold hover:bg-gray-50 transition shadow-sm flex items-center justify-center gap-2"
          >
            <List className="w-5 h-5" />
            過去のグループ履歴を見る
          </button>
        </div>
      </div>
    );
  }

  // ===== 入室画面 =====
  if(!isJoined){
    return(
      <div className="min-h-screen flex items-center justify-center p-4 bg-gray-50">
        <div className="bg-white p-8 rounded-xl shadow-md w-full max-w-sm border border-gray-100 relative">
          <button onClick={() => setCurrentGroupId('')} className="absolute top-4 left-4 p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100">
            <ArrowRight className="w-5 h-5 rotate-180" />
          </button>
          <div className="text-center mb-6 mt-4">
            <div className="inline-block bg-blue-50 text-blue-700 font-mono text-sm px-3 py-1 rounded-full mb-4 font-bold border border-blue-100">
              ID: {currentGroupId}
            </div>
            <h1 className="text-xl font-bold text-gray-800 mb-2">{groupName || 'グループ'} に参加します</h1>
            <p className="text-gray-500 text-sm">あなたの名前を入力してください</p>
          </div>
          <form onSubmit={handleJoinName} className="space-y-4">
            <input 
              value={joinNameInput} 
              onChange={e=>setJoinNameInput(e.target.value)} 
              placeholder="名前 (例: 山田太郎)" 
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-center text-lg" 
              required
            />
            <button className="bg-blue-600 text-white w-full py-3 rounded-lg font-bold hover:bg-blue-700 transition">入室する</button>
          </form>
        </div>
      </div>
    );
  }

  const activePosts = posts.filter(p => p.status !== 'completed');
  const completedPosts = posts.filter(p => p.status === 'completed');

  const totalAmount = activePosts.reduce((sum, post) => {
    let postRemaining = 0;
    if (post.senders && post.amounts) {
      post.senders.forEach(sender => {
        if (!post.receivedFrom?.includes(sender)) postRemaining += (post.amounts[sender] ?? 0);
      });
    }
    return sum + postRemaining;
  }, 0);

  const myPendingPayments = activePosts.filter(post => {
    if (post.senders && post.senders.includes(currentUserName)) return !(post.receivedFrom && post.receivedFrom.includes(currentUserName));
    return false;
  });

  const myPendingTotal = myPendingPayments.reduce((sum, post) => {
    const mine = post.amounts?.[currentUserName] ?? 0;
    return sum + (typeof mine === 'number' ? mine : 0);
  }, 0);

  const ModalOverlay = () => (
    <>
      {isMemberModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-[50] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-lg w-full max-w-sm overflow-hidden flex flex-col max-h-[80vh]">
            <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h2 className="font-bold flex items-center gap-2">
                <Users className="w-5 h-5 text-blue-600" />
                メンバーと設定
              </h2>
              <button onClick={() => setIsMemberModalOpen(false)} className="text-gray-500 hover:text-gray-800">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-4 overflow-y-auto flex-1">

              <h3 className="text-sm font-bold text-gray-500 mb-2">グループ設定</h3>
              <form onSubmit={handleUpdateGroupName} className="flex gap-2 mb-6">
                <input
                  type="text"
                  value={editGroupName}
                  onChange={(e) => setEditGroupName(e.target.value)}
                  placeholder="グループ名"
                  className="flex-1 px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                />
                <button type="submit" disabled={!editGroupName.trim() || editGroupName === groupName} className="px-4 py-2 bg-blue-600 text-white font-medium rounded hover:bg-blue-700 disabled:opacity-50">
                  変更
                </button>
              </form>

              <div className="mb-6 p-3 bg-blue-50 rounded-lg border border-blue-100 flex justify-between items-center">
                <div>
                  <div className="text-xs text-blue-600 font-bold mb-1">現在のあなたの名前</div>
                  <div className="font-bold text-gray-800">{currentUserName}</div>
                </div>
              </div>

              <h3 className="text-sm font-bold text-gray-500 mb-2">メンバー管理</h3>
              <form onSubmit={handleAddNewUser} className="flex gap-2 mb-6">
                <input
                  type="text"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="新しい名前を追加"
                  className="flex-1 px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
                />
                <button type="submit" disabled={!newUserName.trim()} className="px-4 py-2 bg-blue-600 text-white font-medium rounded hover:bg-blue-700 disabled:opacity-50">
                  追加
                </button>
              </form>

              <div className="space-y-2 mb-8">
                <h3 className="text-sm font-bold text-gray-500 mb-2">登録済みメンバー</h3>
                {registeredUsers.length === 0 ? (
                  <p className="text-sm text-gray-400 text-center py-4">登録者がいません</p>
                ) : (
                  registeredUsers.map(name => (
                    <div key={name} className="flex justify-between items-center p-3 bg-gray-50 rounded border border-gray-100">
                      <span className="font-medium text-gray-700">{name}</span>
                      <button onClick={() => handleDeleteUser(name)} className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="border-t border-gray-200 pt-4">
                <button onClick={handleLeaveGroup} className="w-full py-3 flex items-center justify-center gap-2 text-red-600 font-bold bg-red-50 rounded-lg hover:bg-red-100 transition">
                  <LogOut className="w-4 h-4" />
                  このグループから退出する
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-lg w-full max-w-sm p-6 border border-gray-100">
            <p className="text-gray-800 font-medium mb-6 whitespace-pre-line text-sm leading-relaxed">{confirmModal.message}</p>
            <div className="flex justify-end gap-3">
              {!confirmModal.isAlertOnly && (
                <button onClick={() => setConfirmModal({ isOpen: false, message: '', onConfirm: null, isAlertOnly: false })} className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg font-bold text-sm hover:bg-gray-300 transition">
                  キャンセル
                </button>
              )}
              <button onClick={() => { if (confirmModal.onConfirm) confirmModal.onConfirm(); setConfirmModal({ isOpen: false, message: '', onConfirm: null, isAlertOnly: false }); }} className="px-4 py-2 bg-blue-500 text-white rounded-lg font-bold text-sm hover:bg-blue-600 transition">
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  return(
    <div className="min-h-screen bg-gray-50 pb-20">
      
      <ModalOverlay />

      <header className="bg-blue-600 text-white p-4 shadow-md sticky top-0 z-10 flex justify-between items-center">
        <div>
          <h1 className="text-base sm:text-lg font-bold leading-tight flex items-center gap-2">
            {groupName || '精算掲示板'}
          </h1>
          <div className="text-[10px] text-blue-200 font-mono mt-0.5">ID: {currentGroupId}</div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={() => setCurrentView('history')} className="text-xs font-bold bg-blue-500 hover:bg-blue-700 text-white px-2 py-1.5 rounded transition shadow-sm flex items-center gap-1" title="履歴">
            <List className="w-4 h-4" />
          </button>
          <button onClick={handleInviteCopy} className="text-xs font-bold bg-white text-blue-700 px-2 py-1.5 rounded shadow-sm flex items-center gap-1 hover:bg-blue-50 transition">
            {copiedId === 'invite' ? <CheckCircle className="w-3.5 h-3.5 text-green-500" /> : <UserPlus className="w-3.5 h-3.5" />}
            招待
          </button>
          <button onClick={() => { setIsMemberModalOpen(true); setEditGroupName(groupName || ''); }} className="p-1.5 hover:bg-blue-700 rounded transition flex items-center gap-1 shrink-0" title="設定とメンバー管理">
            <Users className="w-5 h-5" />
          </button>
          <button onClick={goHome} className="text-xs font-bold bg-white text-blue-700 px-2 py-1.5 rounded shadow-sm hover:bg-blue-50 transition ml-1">
            戻る
          </button>
        </div>
      </header>

      <div className="max-w-md mx-auto p-4 space-y-5 mt-2">

        {myPendingPayments.length > 0 && (
          <div className="bg-red-50 border border-red-200 p-4 rounded-xl shadow-sm flex items-start gap-3 animate-pulse">
            <AlertCircle className="w-6 h-6 text-red-500 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-red-700 text-sm">未払いの精算があります</h3>
              <p className="text-sm text-red-600 mt-1">あなた宛の請求が <span className="font-bold text-lg">{myPendingPayments.length}</span> 件（合計: ¥{myPendingTotal.toLocaleString()}）あります。</p>
            </div>
          </div>
        )}

        <div className="bg-white rounded-xl shadow-sm p-4 border border-gray-100 flex items-center justify-between">
          <span className="text-gray-500 font-medium">全体の未完了合計</span>
          <span className="text-2xl font-bold text-blue-600">¥{totalAmount.toLocaleString()}</span>
        </div>

        {!isFormOpen && (
          <button onClick={openForm} className="w-full bg-blue-100 p-4 rounded-xl font-bold flex items-center justify-center gap-2 text-blue-700 hover:bg-blue-200 transition shadow-sm">
            <Plus className="w-5 h-5" />
            精算を記録する
          </button>
        )}

        {isFormOpen && (
          <form onSubmit={handleSubmit} className="bg-white p-5 space-y-5 rounded-xl shadow-md border border-gray-200">
            <h2 className="text-lg font-bold flex items-center gap-2 mb-2">
              <Edit className="w-5 h-5 text-blue-500" />
              {editingPostId ? '精算の記録を編集' : '精算の記録を追加'}
            </h2>

            <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 space-y-4">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">渡す人 (複数選択可) *</label>
                <div className="flex flex-wrap gap-2 mb-2">
                  {registeredUsers.length === 0 ? (
                    <span className="text-sm text-gray-400">ヘッダーのアイコンからメンバーを登録してください</span>
                  ) : (
                    registeredUsers.map(name=>(
                      <button key={name} type="button"
                        onClick={()=>toggleSender(name)}
                        className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${senders.includes(name) ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-600 border-gray-300 hover:bg-gray-100"}`}
                        >
                        {name}
                      </button>
                    ))
                  )}
                </div>
                {senders.length === 0 && <p className="text-xs text-red-500">※渡す人を選択してください</p>}
              </div>

              <div className="flex justify-center"><ArrowRight className="w-6 h-6 text-gray-400" /></div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">貰う人 *</label>
                <select value={receiver} onChange={e=>setReceiver(e.target.value)} required className="w-full border border-gray-300 p-2.5 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white">
                  <option value="">選択してください</option>
                  {registeredUsers.map(name=><option key={name} value={name}>{name}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">項目 *</label>
              <div className="relative">
                <FileText className="w-5 h-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                <input
                  required
                  value={itemName}
                  onChange={e=>setItemName(e.target.value)}
                  placeholder="合宿代、備品代など"
                  className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
            </div>

            <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
              <div className="flex items-center gap-2 mb-3 text-gray-700 font-bold text-sm">
                <Calculator className="w-4 h-4" />
                <span>金額設定 *</span>
              </div>

              <div className="flex gap-1 mb-4 bg-gray-200 p-1 rounded-lg">
                <button type="button" onClick={() => setCalcMode('split')} className={`flex-1 py-1.5 text-xs font-bold rounded-md transition ${calcMode === 'split' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-500 hover:bg-gray-300'}`}>割り勘</button>
                <button type="button" onClick={() => setCalcMode('each')} className={`flex-1 py-1.5 text-xs font-bold rounded-md transition ${calcMode === 'each' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-500 hover:bg-gray-300'}`}>1人あたり</button>
                <button type="button" onClick={() => setCalcMode('manual')} className={`flex-1 py-1.5 text-xs font-bold rounded-md transition ${calcMode === 'manual' ? 'bg-white shadow-sm text-blue-600' : 'text-gray-500 hover:bg-gray-300'}`}>個別指定</button>
              </div>

              {calcMode === 'split' && (
                <div className="mb-4">
                  <label className="block text-xs font-bold text-gray-500 mb-1">合計金額を入力 (自動で人数割り)</label>
                  <div className="relative">
                    <DollarSign className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                    <input type="number" min="0" required={calcMode === 'split'} value={splitTotal} onChange={(e) => setSplitTotal(e.target.value)} className="w-full pl-9 pr-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-lg font-bold" placeholder="全体の合計額" />
                  </div>
                  <p className="text-xs text-gray-500 mt-1 pl-1">※端数は上から順に1円ずつ加算されます</p>
                </div>
              )}

              {calcMode === 'each' && (
                <div className="mb-4">
                  <label className="block text-xs font-bold text-gray-500 mb-1">1人あたりの金額を入力</label>
                  <div className="relative">
                    <DollarSign className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                    <input type="number" min="0" required={calcMode === 'each'} value={eachAmount} onChange={(e) => setEachAmount(e.target.value)} className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="1人分の額" />
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-gray-200">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-bold text-gray-500">内訳</span>
                  <span className="text-sm font-bold text-blue-600">合計: ¥{currentTotalSum.toLocaleString()}</span>
                </div>
                
                {senders.length === 0 ? (
                  <p className="text-xs text-center text-gray-400 py-2">渡す人を選択してください</p>
                ) : (
                  senders.map(sender => (
                    <div key={sender} className="flex items-center justify-between bg-white p-2 border border-gray-200 rounded text-sm">
                      <span className="font-medium text-gray-700">{sender}</span>
                      {calcMode === 'manual' ? (
                        <div className="flex items-center gap-1">
                          <input type="number" min="0" value={manualAmounts[sender] ?? ''} onChange={(e) => setManualAmounts({...manualAmounts, [sender]: e.target.value})} className="w-24 text-right border border-gray-300 rounded px-2 py-1 focus:ring-1 focus:ring-blue-500 outline-none" placeholder="0" />
                          <span className="text-gray-500">円</span>
                        </div>
                      ) : (
                        <span className="font-bold text-gray-800">¥{calculatedAmounts[sender]?.toLocaleString() ?? 0}</span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">支払日</label>
              <div className="relative">
                <Calendar className="w-5 h-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">証拠画像 (領収書など)</label>
              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-gray-300 border-dashed rounded-lg cursor-pointer bg-gray-50 hover:bg-gray-100 overflow-hidden relative">
                {imagePreview ? (
                  <img src={imagePreview} alt="Preview" className="w-full h-full object-contain" />
                ) : (
                  <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <Camera className="w-8 h-8 text-gray-400 mb-2" />
                    <p className="text-sm text-gray-500">タップして画像を添付</p>
                  </div>
                )}
                <input type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
              </label>
              {imagePreview && (
                <button 
                  type="button" 
                  onClick={(e) => { e.preventDefault(); setImagePreview(null); }}
                  className="text-sm text-red-500 mt-2 hover:underline"
                >
                  画像を削除
                </button>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">メモ</label>
              <textarea
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                rows="2"
                placeholder="特記事項があれば入力"
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setIsFormOpen(false)} disabled={isSubmitting} className="flex-1 py-3 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 disabled:opacity-50 transition">
                キャンセル
              </button>
              <button type="submit" disabled={isSubmitting || senders.length === 0 || currentTotalSum === 0} className="flex-1 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center transition">
                {isSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : '記録する'}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-4">
          <h3 className="text-gray-500 font-medium text-sm pl-1 border-b pb-2">未完了の記録一覧</h3>
          
          {activePosts.length === 0 ? (
            <div className="text-center py-10 bg-white rounded-xl border border-gray-100 text-gray-400">
              <CheckCircle className="w-12 h-12 mx-auto mb-3 text-green-200" />
              <p>未完了の精算はありません</p>
            </div>
          ) : (
            activePosts.map(p=>{
              const canEditOrDelete = p.receiver === currentUserName || p.creatorUid === user.uid;
              const canReceive = p.receiver === currentUserName;
              const displayTotal = p.totalAmount ?? 0;

              return (
                <div key={p.id} className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="p-4 border-b border-gray-100">
                    <div className="flex justify-between items-start mb-3">
                      <div className="flex-1 pr-2">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="inline-block px-2 py-1 bg-gray-100 text-gray-700 text-xs font-bold rounded">
                            {p.itemName}
                          </span>
                          {canEditOrDelete && (
                            <button onClick={() => handleEdit(p)} className="text-gray-500 hover:text-blue-600 transition p-1 bg-gray-50 rounded-full" title="編集する">
                              <Edit className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div className="text-sm font-bold text-gray-700">
                          貰う人: <span className="text-blue-700">{p.receiver}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xl font-bold text-gray-800">¥{displayTotal.toLocaleString()}</p>
                        <p className="text-xs text-gray-400 mt-1 flex items-center justify-end gap-1">
                          <Calendar className="w-3 h-3" />
                          {p.date || new Date(p.timestamp).toLocaleDateString()}
                        </p>
                      </div>
                    </div>

                    <div className="bg-gray-50 rounded-lg p-3 border border-gray-100">
                      <div className="text-xs text-gray-500 font-bold mb-2">内訳 (渡す人)</div>
                      <div className="space-y-2">
                        {p.senders && p.senders.map(s => {
                          const isReceived = p.receivedFrom?.includes(s);
                          const amIPayer = s === currentUserName;
                          const amount = p.amounts ? p.amounts[s] : 0;
                          const isProcessing = processingReceives.has(`${p.id}_${s}`);
                          
                          return (
                            <div key={s} className={`flex justify-between items-center text-sm border-b border-gray-200/60 pb-1 last:border-0 last:pb-0 ${amIPayer && !isReceived ? 'bg-red-50 -mx-1 px-1 rounded' : ''}`}>
                              <span className={`${isReceived ? 'text-gray-400 line-through' : (amIPayer ? 'text-red-600 font-bold' : 'text-gray-700')}`}>
                                {s} {amIPayer && !isReceived && '(あなた)'}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className={`${isReceived ? 'text-gray-400 line-through' : 'font-bold text-gray-800'}`}>
                                  ¥{Number(amount).toLocaleString()}
                                </span>
                                {canReceive && !isReceived && (
                                  <button disabled={isProcessing} onClick={() => confirmAction(`受け取りを確認しましたか？`, () => handleReceive(p.id, s))} className="text-xs bg-blue-100 text-blue-700 hover:bg-blue-200 px-2 py-1 rounded transition w-12 text-center disabled:opacity-50 flex justify-center items-center">
                                    {isProcessing ? <Loader2 className="w-3 h-3 animate-spin" /> : '受取'}
                                  </button>
                                )}
                                {(isReceived) && <span className="text-xs text-green-600 font-bold w-12 text-center">済</span>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {p.memo && (
                    <div className="px-4 pb-2 pt-2 bg-gray-50 border-b border-gray-100">
                      <p className="text-gray-600 text-sm p-2 bg-white rounded border border-gray-200">
                        {p.memo}
                      </p>
                    </div>
                  )}

                  {p.imageUrl && (
                    <div className="border-b border-gray-100 bg-gray-50 p-2">
                      <img src={p.imageUrl} alt="証拠画像" className="w-full max-h-64 object-contain rounded border border-gray-200 bg-white" />
                    </div>
                  )}

                  <div className="p-3 bg-gray-50 flex justify-between items-center">
                    <div className="flex-1">
                      {canEditOrDelete ? (
                        <button onClick={() => confirmAction('この記録を取り消し（削除）しますか？', () => handleDelete(p.id))} className="text-red-500 hover:text-red-700 text-xs flex items-center gap-1 font-medium">
                          <Trash2 className="w-4 h-4" /> 完全に削除
                        </button>
                      ) : (
                        <span className="text-xs text-gray-400">※ {p.receiver} さんが受取確認します</span>
                      )}
                    </div>

                    <button
                      onClick={() => handleShare(p)}
                      className="flex items-center gap-1 text-sm text-gray-600 hover:text-blue-600 bg-white border border-gray-200 px-3 py-1.5 rounded shadow-sm transition shrink-0"
                    >
                      {copiedId === p.id ? <CheckCircle className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                      {copiedId === p.id ? 'コピー済' : '共有用にコピー'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="pt-4 border-t border-gray-200">
          <button onClick={() => setShowHistory(!showHistory)} className="w-full py-3 flex items-center justify-center gap-2 text-gray-600 hover:text-blue-600 font-bold bg-white rounded-xl shadow-sm border border-gray-100 transition">
            <History className="w-5 h-5" />
            {showHistory ? '完了履歴を閉じる' : '完了済みの記録を表示'}
          </button>

          {showHistory && (
            <div className="mt-4 space-y-4 opacity-70">
              {completedPosts.length === 0 ? (
                <div className="text-center py-6 text-gray-400 text-sm bg-gray-50 rounded-xl border border-gray-100">完了履歴はありません</div>
              ) : (
                completedPosts.map(p => (
                  <div key={p.id} className="bg-white rounded-xl border border-gray-200 p-4 grayscale-[30%]">
                    <div className="flex justify-between mb-2">
                      <span className="text-xs bg-gray-100 px-2 py-1 rounded font-bold text-gray-700">{p.itemName}</span>
                      <span className="text-xs text-green-600 font-bold bg-green-50 px-2 py-1 rounded">完了済</span>
                    </div>
                    <div className="text-sm font-bold text-gray-700">貰う人: <span className="text-blue-700">{p.receiver}</span></div>
                    <div className="text-sm mt-1 text-gray-500">支払: {p.senders?.join(', ')}</div>
                    <div className="text-right text-lg font-bold mt-2">¥{p.totalAmount?.toLocaleString()}</div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}