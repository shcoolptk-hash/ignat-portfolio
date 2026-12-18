const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];

// Тема оформления.
const themeToggle = $('#themeToggle');
themeToggle.addEventListener('click', () => {
  document.body.classList.toggle('light');
  const light = document.body.classList.contains('light');
  themeToggle.textContent = light ? '☾' : '☼';
  localStorage.setItem('portfolio-theme', light ? 'light' : 'dark');
});
if (localStorage.getItem('portfolio-theme') === 'light') {
  document.body.classList.add('light'); themeToggle.textContent = '☾';
}

// Мобильная навигация.
const menuToggle = $('#menuToggle');
const mainNav = $('#mainNav');
menuToggle.addEventListener('click', () => {
  const opened = mainNav.classList.toggle('open');
  menuToggle.setAttribute('aria-expanded', String(opened));
  menuToggle.textContent = opened ? '×' : '☰';
});
$$('#mainNav a').forEach(link => link.addEventListener('click', () => {
  mainNav.classList.remove('open'); menuToggle.setAttribute('aria-expanded', 'false'); menuToggle.textContent = '☰';
}));

// Поиск и фильтрация учебных карточек.
let activeFilter = 'all';
const searchInput = $('#workSearch');
const cards = $$('.work-card[data-category]');
function filterWorks() {
  const query = searchInput.value.trim().toLocaleLowerCase('ru');
  let visible = 0;
  cards.forEach(card => {
    const matchesCategory = activeFilter === 'all' || card.dataset.category === activeFilter;
    const matchesQuery = card.textContent.toLocaleLowerCase('ru').includes(query);
    card.hidden = !(matchesCategory && matchesQuery);
    if (!card.hidden) visible++;
  });
  $('#emptyState').hidden = visible !== 0;
}
searchInput.addEventListener('input', filterWorks);
$$('.filter').forEach(button => button.addEventListener('click', () => {
  $$('.filter').forEach(item => item.classList.remove('active'));
  button.classList.add('active'); activeFilter = button.dataset.filter; filterWorks();
}));

// Демонстрационный счётчик.
let clicks = 0;
$('#counterButton').addEventListener('click', () => { clicks++; $('#counterValue').textContent = clicks; });

// Подключение к Supabase. До добавления реальных ключей отправка не имитируется.
const config = window.SUPABASE_CONFIG || {};
const configured = window.supabase && config.url && config.anonKey &&
  config.url.startsWith('https://') && !config.url.includes('ВСТАВЬТЕ') && !config.anonKey.includes('ВСТАВЬТЕ');
const dbStatus = $('#databaseStatus');
const formStatus = $('#formStatus');
const adminStatus = $('#adminStatus');
const countNode = $('#savedCount');
let client = null;
let currentUser = null;
if (configured) {
  client = window.supabase.createClient(config.url, config.anonKey);
  dbStatus.textContent = 'Подключение к Supabase настроено. Отправленные сообщения сохраняются в серверной базе.';
  refreshPublicCount();
} else {
  dbStatus.textContent = 'База данных пока не подключена: добавьте URL и public anon key в config.js, затем выполните supabase-setup.sql по инструкции README.';
}

async function refreshPublicCount() {
  // Количество записей показываем только вошедшему владельцу, чтобы не открывать даже метаданные посетительских сообщений публично.
  if (!client || !currentUser) { countNode.textContent = '—'; return; }
  const { count, error } = await client.from('portfolio_messages').select('*', { count: 'exact', head: true });
  countNode.textContent = error ? '—' : String(count ?? 0);
}

$('#contactForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  if (!client) {
    formStatus.textContent = 'Сначала подключите Supabase: заполните config.js и выполните SQL-настройку.';
    return;
  }
  const data = new FormData(form);
  const entry = {
    name: String(data.get('name')).trim(),
    topic: String(data.get('topic')).trim(),
    message: String(data.get('message')).trim()
  };
  if (entry.name.length < 2 || entry.message.length < 5) {
    formStatus.textContent = 'Проверьте заполнение обязательных полей.'; return;
  }
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true; formStatus.textContent = 'Отправка…';
  const { error } = await client.from('portfolio_messages').insert(entry);
  submit.disabled = false;
  if (error) {
    formStatus.textContent = 'Не удалось сохранить сообщение. Проверьте подключение и настройки доступа базы.';
    console.error('Supabase insert error:', error); return;
  }
  form.reset(); formStatus.textContent = 'Сообщение успешно сохранено. Спасибо!';
  await refreshPublicCount();
});

// Панель владельца: просмотр, добавление (через форму выше), редактирование и удаление.
async function loadAdminMessages() {
  if (!client || !currentUser) return;
  const list = $('#adminMessages'); list.textContent = 'Загрузка…';
  const { data, error } = await client.from('portfolio_messages').select('id,name,topic,message,created_at').order('created_at', { ascending: false });
  if (error) { list.textContent = 'Не удалось получить записи. Проверьте RLS-политику владельца.'; console.error(error); return; }
  list.replaceChildren();
  countNode.textContent = String(data.length);
  if (!data.length) { list.textContent = 'Записей пока нет.'; return; }
  data.forEach(row => {
    const item = document.createElement('article'); item.className = 'admin-message';
    const title = document.createElement('strong'); title.textContent = `${row.name} · ${row.topic}`;
    const message = document.createElement('p'); message.textContent = row.message;
    const date = document.createElement('small'); date.textContent = new Date(row.created_at).toLocaleString('ru-RU');
    const actions = document.createElement('div'); actions.className = 'admin-message-actions';
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'text-button'; edit.textContent = 'Редактировать';
    edit.addEventListener('click', async () => {
      const newMessage = prompt('Изменить текст сообщения:', row.message);
      if (newMessage === null) return;
      const cleaned = newMessage.trim(); if (cleaned.length < 5) { alert('Текст должен содержать минимум 5 символов.'); return; }
      const { error: updateError } = await client.from('portfolio_messages').update({ message: cleaned }).eq('id', row.id);
      if (updateError) { alert('Не удалось обновить запись.'); console.error(updateError); return; }
      await loadAdminMessages(); await refreshPublicCount();
    });
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'text-button danger'; remove.textContent = 'Удалить';
    remove.addEventListener('click', async () => {
      if (!confirm('Удалить эту запись?')) return;
      const { error: deleteError } = await client.from('portfolio_messages').delete().eq('id', row.id);
      if (deleteError) { alert('Не удалось удалить запись.'); console.error(deleteError); return; }
      await loadAdminMessages(); await refreshPublicCount();
    });
    actions.append(edit, remove); item.append(title, message, date, actions); list.append(item);
  });
}

$('#adminSignIn').addEventListener('click', async () => {
  if (!client) { adminStatus.textContent = 'Сначала подключите Supabase.'; return; }
  const email = $('#adminEmail').value.trim(); const password = $('#adminPassword').value;
  if (!email || !password) { adminStatus.textContent = 'Введите email и пароль.'; return; }
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) { adminStatus.textContent = 'Вход не выполнен. Проверьте данные учётной записи.'; return; }
  currentUser = data.user;
  $('#adminLogin').hidden = true; $('#adminPanel').hidden = false;
  adminStatus.textContent = ''; await loadAdminMessages();
});
$('#adminSignOut').addEventListener('click', async () => {
  if (client) await client.auth.signOut(); currentUser = null;
  $('#adminPanel').hidden = true; $('#adminLogin').hidden = false;
});
