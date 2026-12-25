import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const cfg = window.TEXERO_CONFIG || {};
const configured = cfg.SUPABASE_URL?.startsWith('https://') && !cfg.SUPABASE_URL.includes('YOUR_PROJECT') && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes('YOUR_');
const supabase = configured ? createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
const $ = id => document.getElementById(id);
const cart = new Map();
let categories = [], products = [], activeOrderToken = null, statusTimer = null, staffOrders = [], staffFilter = 'all', toastTimer;
const money = n => `${Number(n || 0).toFixed(Number(n)%1 ? 2 : 0)} ريال`;
const safe = (tag, text, cls) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (cls) node.className = cls; return node; };
function toast(message) { const node = $('toast'); node.textContent = message; node.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => node.classList.remove('show'), 3200); }
function showSheet(id) { ['cartSheet','orderStatusSheet','staffSheet'].forEach(key => { $(key).hidden = key !== id; }); $('shopView').hidden = Boolean(id); }
function closeAll() { showSheet(null); }
function setMenuMessage(message, error = false) { const node = $('menuMessage'); if (node) { node.textContent = message; node.className = error ? 'center error' : 'center muted'; } }

async function loadMenu() {
  if (!supabase) { setMenuMessage('أضف رابط Supabase ومفتاح anon داخل config.js ثم أعد تحميل الصفحة.', true); $('openCartBtn').disabled = true; return; }
  const [catResult, productResult] = await Promise.all([
    supabase.from('categories').select('id,name_ar,name_en,sort_order').eq('is_active', true).order('sort_order'),
    supabase.from('products').select('id,category_id,name_ar,name_en,description_ar,price,sort_order').eq('is_active', true).order('sort_order')
  ]);
  if (catResult.error || productResult.error) { setMenuMessage('تعذر تحميل المنيو. تأكد من تشغيل SQL في مجلد supabase ثم حدّث الصفحة.', true); console.error(catResult.error || productResult.error); return; }
  categories = catResult.data || []; products = productResult.data || []; renderMenu();
}
function renderMenu() {
  const nav = $('categoryNav'), menu = $('menu'), query = $('searchInput').value.trim().toLocaleLowerCase(); nav.replaceChildren(); menu.replaceChildren();
  let visibleCount = 0;
  categories.forEach(category => {
    const matches = products.filter(p => p.category_id === category.id && [p.name_ar,p.name_en,p.description_ar].join(' ').toLocaleLowerCase().includes(query));
    if (!matches.length) return;
    visibleCount += matches.length;
    const jump = safe('button', category.name_ar); jump.addEventListener('click', () => $( `section-${category.id}` )?.scrollIntoView({ behavior: 'smooth', block: 'start' })); nav.append(jump);
    const section = safe('section', undefined, 'menuSection'); section.id = `section-${category.id}`;
    const heading = safe('h2', category.name_ar); heading.append(safe('small', category.name_en || '')); section.append(heading);
    matches.forEach(product => {
      const row = safe('article', undefined, 'it'); const info = safe('div', undefined, 'itemInfo'); info.append(safe('div', product.name_ar));
      if (product.name_en) info.append(safe('small', product.name_en)); if (product.description_ar) info.append(safe('small', product.description_ar));
      if (product.image_url) { const image = safe('img'); image.src = product.image_url; image.alt = product.name_ar; image.loading = 'lazy'; image.className = 'productThumb'; row.append(image); }
      const price = safe('div', undefined, 'price'); price.append(document.createTextNode(Number(product.price).toFixed(Number(product.price)%1 ? 2 : 0)), safe('small', 'ريال'));
      const qty = safe('div', undefined, 'qty'); qty.dataset.productId = product.id; renderQty(qty, product.id); row.append(info, price, qty); section.append(row);
    }); menu.append(section);
  });
  if (!visibleCount) menu.append(safe('p', query ? 'ما لقينا وجبة بهذا الاسم.' : 'المنيو فارغ حالياً.', 'empty'));
  updateCartUI();
}
function renderQty(box, id) { box.replaceChildren(); const quantity = cart.get(id) || 0; if (quantity) { const minus = safe('button', '−'); minus.setAttribute('aria-label','تقليل الكمية'); minus.addEventListener('click', () => changeQty(id,-1)); box.append(minus, safe('b', String(quantity))); } const plus = safe('button', '+'); plus.setAttribute('aria-label','زيادة الكمية'); plus.addEventListener('click', () => changeQty(id,1)); box.append(plus); }
function changeQty(id, delta) { const next = Math.min(20, (cart.get(id) || 0) + delta); if (next <= 0) cart.delete(id); else cart.set(id,next); document.querySelectorAll(`[data-product-id="${CSS.escape(id)}"]`).forEach(node => renderQty(node,id)); updateCartUI(); }
function cartItems() { return [...cart.entries()].map(([id,quantity]) => { const product = products.find(p => p.id === id); return product ? {...product,quantity} : null; }).filter(Boolean); }
function cartTotal() { return cartItems().reduce((sum,item) => sum + Number(item.price)*item.quantity,0); }
function updateCartUI() { const count = [...cart.values()].reduce((a,b)=>a+b,0); $('openCartBtn').disabled = count === 0; $('openCartBtn').textContent = count ? `عرض السلة (${count}) – ${money(cartTotal())}` : 'اختر من المنيو'; $('placeOrderBtn').disabled = count === 0; }
function renderCart() {
  const lines = $('cartLines'); lines.replaceChildren();
  cartItems().forEach(item => { const row = safe('div',undefined,'row'); row.append(safe('span',`${item.quantity} × ${item.name_ar}`),safe('strong',money(Number(item.price)*item.quantity))); lines.append(row); });
  $('cartTotal').textContent = money(cartTotal()); $('placeOrderBtn').disabled = cart.size === 0;
}
async function placeOrder() {
  const name = $('customerName').value.trim(); $('checkoutError').textContent = '';
  if (!name) { $('checkoutError').textContent = 'اكتب اسمك أولاً.'; $('customerName').focus(); return; }
  if (!supabase) { $('checkoutError').textContent = 'قاعدة البيانات غير مهيأة. راجع ملف config.js.'; return; }
  const button = $('placeOrderBtn'); button.disabled = true; button.textContent = 'جارٍ إرسال الطلب...';
  const payload = cartItems().map(item => ({ product_id: item.id, quantity: item.quantity }));
  const { data, error } = await supabase.rpc('create_order', { p_customer_name:name, p_customer_phone:$('customerPhone').value.trim() || null, p_customer_note:$('customerNote').value.trim() || null, p_items:payload });
  button.textContent = 'تأكيد وإرسال الطلب';
  if (error) { $('checkoutError').textContent = error.message.includes('PRODUCT') ? 'أحد الأصناف لم يعد متاحاً. حدّث المنيو وحاول.' : 'تعذر إرسال الطلب. تأكد من الاتصال وحاول مرة أخرى.'; console.error(error); updateCartUI(); return; }
  activeOrderToken = data.tracking_token; stopStatusUpdates();
  cart.clear(); $('customerNote').value = ''; $('customerName').value = ''; $('customerPhone').value = '';
  $('orderNumber').textContent = `#${data.order_number}`;
  $('orderTotal').textContent = money(data.total);
  $('orderStatusTitle').textContent = 'تم استلام طلبك بنجاح';
  $('orderStatusMessage').textContent = 'سنبدأ تجهيز طلبك، وستتحدث الحالة هنا تلقائياً.';
  updateOrderProgress('new');
  showSheet('orderStatusSheet'); startStatusUpdates(); toast('تم إرسال طلبك بنجاح');
}
function statusText(status) { return ({new:'تم استلام طلبك',preparing:'طلبك قيد التحضير',ready:'طلبك جاهز للاستلام',completed:'تم تسليم الطلب',cancelled:'تم إلغاء الطلب'})[status] || 'حالة الطلب'; }
function updateOrderProgress(status) {
  const steps = ['new','preparing','ready','completed'];
  const current = steps.indexOf(status);
  $('orderProgress').querySelectorAll('span').forEach(span => span.classList.toggle('done', steps.indexOf(span.dataset.step) <= current && current >= 0));
}
async function refreshOrderStatus() {
  if (!activeOrderToken || !supabase) return;
  const { data, error } = await supabase.rpc('get_public_order_status',{p_tracking_token:activeOrderToken});
  if (error || !data?.order_number) return;
  $('orderStatusTitle').textContent = statusText(data.status);
  $('orderStatusMessage').textContent = data.status === 'ready' ? 'تفضل إلى الكاشير لاستلام طلبك. بالهناء والعافية!' : data.status === 'completed' ? 'تم تسليم طلبك، شكرًا لزيارتك TEXERO.' : data.status === 'cancelled' ? 'تم إلغاء الطلب. يرجى مراجعة الموظف.' : 'ستتحدث حالة طلبك هنا تلقائياً.';
  updateOrderProgress(data.status);
  if (data.status === 'ready') notifyReady();
  if (['completed','cancelled'].includes(data.status)) stopStatusUpdates();
}
let notifiedReady = false;
function notifyReady() { if (notifiedReady) return; notifiedReady = true; toast('طلبك جاهز للاستلام!'); try { if ('Notification' in window && Notification.permission === 'granted') new Notification('تيكسيرو', {body:'طلبك جاهز للاستلام.'}); } catch {} try { if (navigator.vibrate) navigator.vibrate([250,120,250]); } catch {} }
function startStatusUpdates() { stopStatusUpdates(); notifiedReady = false; refreshOrderStatus(); statusTimer = setInterval(refreshOrderStatus,5000); }
function stopStatusUpdates() { if (statusTimer) clearInterval(statusTimer); statusTimer = null; }

async function staffLogin() {
  $('staffError').textContent = ''; const email = $('staffEmail').value.trim(), password = $('staffPassword').value; if (!email || !password) { $('staffError').textContent = 'أدخل البريد وكلمة المرور.'; return; }
  const button = $('staffLoginBtn'); button.disabled = true;
  const {error} = await supabase.auth.signInWithPassword({email,password}); button.disabled = false;
  if (error) { $('staffError').textContent = 'تعذر تسجيل الدخول. تحقق من بيانات الحساب.'; return; }
  await loadStaffPanel();
}
async function loadStaffPanel() {
  const {data:{user}} = await supabase.auth.getUser(); if (!user) return;
  const {data:profile,error} = await supabase.from('profiles').select('role,display_name').eq('id',user.id).single();
  if (error || !['cashier','admin'].includes(profile?.role)) { await supabase.auth.signOut(); $('staffError').textContent = 'هذا الحساب غير مصرح له بدخول شاشة الموظفين.'; $('staffLogin').hidden = false; $('cashierPanel').hidden = true; return; }
  $('staffLogin').hidden = true; $('cashierPanel').hidden = false; $('staffIdentity').textContent = profile.display_name || user.email; await loadStaffOrders();
}
async function loadStaffOrders() {
  const {data,error} = await supabase.from('orders').select('id,order_number,customer_name,customer_phone,customer_note,status,total,created_at,order_items(id,product_name_ar,unit_price,quantity,line_total)').order('created_at',{ascending:true}).limit(100);
  if (error) { $('cashierOrders').textContent = 'تعذر تحميل الطلبات.'; console.error(error); return; }
  staffOrders = data || []; renderStaffOrders();
}
function renderStaffOrders() {
  const box = $('cashierOrders'); box.replaceChildren(); const visible = staffOrders.filter(o => staffFilter === 'all' ? true : o.status === staffFilter);
  if (!visible.length) { box.append(safe('p','لا توجد طلبات في هذا القسم.','empty')); return; }
  visible.forEach(order => {
    const card = safe('article',undefined,`card ${order.status}`); const head = safe('h3'); head.append(safe('span',`#${order.order_number} · ${order.customer_name}`),safe('span',money(order.total))); card.append(head);
    card.append(safe('p',new Date(order.created_at).toLocaleString('ar-SA',{dateStyle:'short',timeStyle:'short'}),'tiny muted'));
    (order.order_items || []).forEach(item => card.append(safe('div',`${item.quantity} × ${item.product_name_ar} — ${money(item.line_total)}`,'cardItems')));
    if (order.customer_phone) card.append(safe('p',`الجوال: ${order.customer_phone}`,'tiny muted'));
    if (order.customer_note) card.append(safe('p',`ملاحظة: ${order.customer_note}`,'note'));
    const actions = safe('div',undefined,'orderActions');
    const transitions = ({new:[['preparing','بدء التحضير'],['cancelled','إلغاء الطلب']],preparing:[['ready','الطلب جاهز'],['cancelled','إلغاء الطلب']],ready:[['completed','تم التسليم']]})[order.status] || [];
    transitions.forEach(([status,label]) => { const btn = safe('button',label,status === 'cancelled' ? '' : 'p'); btn.addEventListener('click',()=>changeOrderStatus(order.id,status,btn)); actions.append(btn); }); card.append(actions); box.append(card);
  });
}
async function changeOrderStatus(id,status,button) { button.disabled = true; const {error} = await supabase.rpc('update_order_status',{p_order_id:id,p_status:status}); button.disabled = false; if (error) { toast('تعذر تحديث حالة الطلب'); console.error(error); return; } toast('تم تحديث حالة الطلب'); await loadStaffOrders(); }
async function logoutStaff() { await supabase.auth.signOut(); $('staffLogin').hidden = false; $('cashierPanel').hidden = true; $('staffPassword').value = ''; }

$('searchInput').addEventListener('input',renderMenu);
$('openCartBtn').addEventListener('click',()=>{renderCart();showSheet('cartSheet');});
$('placeOrderBtn').addEventListener('click',placeOrder);
$('newOrderBtn').addEventListener('click',()=>showSheet(null));
$('staffOpenBtn').addEventListener('click',async()=>{showSheet('staffSheet'); if (supabase) { const {data:{session}} = await supabase.auth.getSession(); if (session) await loadStaffPanel(); }});
$('staffLoginBtn').addEventListener('click',staffLogin);
$('staffLogoutBtn').addEventListener('click',logoutStaff);
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',closeAll));
document.querySelectorAll('.filters button').forEach(button=>button.addEventListener('click',()=>{staffFilter=button.dataset.status;document.querySelectorAll('.filters button').forEach(b=>b.classList.toggle('selected',b===button));renderStaffOrders();}));

if (supabase) {
  loadMenu();
  supabase.auth.getSession().then(({data})=>{if (data.session && !$('staffSheet').hidden) loadStaffPanel();});
  supabase.auth.onAuthStateChange((_event,session)=>{if (!session) { $('staffLogin').hidden = false; $('cashierPanel').hidden = true; }});
  // مزامنة شاشة الكاشير تلقائياً حتى لو لم يتم تفعيل Realtime في المشروع.
  setInterval(()=>{if (!$('cashierPanel').hidden) loadStaffOrders();},10000);
} else {
  setMenuMessage('قبل تشغيل الموقع: افتح config.js وأضف Project URL و anon key من Supabase.',true);
}
