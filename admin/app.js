(function () {
  const state = {
    client: null,
    session: null,
    profile: null,
    profiles: [],
    leads: [],
    sales: [],
    payments: [],
    commissions: [],
    payouts: [],
    clients: [],
    batches: [],
    projects: [],
    developerPayments: [],
    referrals: [],
    referralCommissions: [],
    referralCode: null,
    referralClaimed: false,
    qualifications: []
  };
  let authMode = 'signin';
  let otpEmail = '';

  const $ = (id) => document.getElementById(id);
  const panels = ['setup-message', 'auth-panel', 'status-panel', 'dashboard'];

  function showPanel(id) {
    panels.forEach((panel) => $(panel).classList.toggle('hidden', panel !== id));
  }

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function money(value) {
    return Number(value || 0).toFixed(2);
  }

  function showError(error) {
    console.error(error);
    alert(error.message || String(error));
  }

  function setText(id, text) {
    const el = $(id);
    if (el) el.textContent = text;
  }

  function showAuth(mode) {
    authMode = mode;
    otpEmail = '';
    showPanel('auth-panel');
    $('auth-form').classList.remove('hidden');
    $('otp-form').classList.add('hidden');
    $('full-name-field').classList.toggle('hidden', mode === 'signin');
    $('role-field').classList.toggle('hidden', mode === 'signin');
    $('auth-submit').textContent = mode === 'signin' ? 'Email me a code' : 'Create account and email me a code';
    $('toggle-auth').textContent = mode === 'signin' ? 'Create account' : 'Back to sign in';
    $('auth-message').textContent = '';
    $('otp').value = '';
  }

  function showStatus(title, message) {
    setText('status-title', title);
    setText('status-message', message);
    showPanel('status-panel');
  }

  async function init() {
    try {
      const cfg = window.SUPABASE_CONFIG || {};
      state.referralCode = new URLSearchParams(window.location.search).get('ref');
      if (!cfg.url || !cfg.anonKey) {
        showPanel('setup-message');
        return;
      }
      if (typeof supabase === 'undefined') {
        showPanel('setup-message');
        $('setup-message').innerHTML = '<h1>Sign-in unavailable</h1><p>The Supabase library could not be loaded. Refresh the page or check your connection.</p>';
        return;
      }
      const resetLink = document.getElementById('reset-admin-link');
      if (resetLink && cfg.adminResetEmail) {
        resetLink.href = 'mailto:' + cfg.adminResetEmail + '?subject=Login%20help%20request';
      }
      showAuth('signin');
      state.client = supabase.createClient(cfg.url, cfg.anonKey);
      const { data, error } = await state.client.auth.getSession();
      if (error) throw error;
      state.session = data.session;
      if (state.session) await loadProfile();
      else showAuth('signin');

      state.client.auth.onAuthStateChange((_event, session) => {
        state.session = session;
        if (session) loadProfile();
        else showAuth('signin');
      });
    } catch (error) {
      console.error(error);
      showAuth('signin');
      $('auth-message').textContent = 'Unable to connect to Supabase. Check your connection and try again.';
    }
  }

  async function loadProfile(retry = 0) {
    if (!state.session) return showAuth('signin');
    const { data: profile, error } = await state.client
      .from('profiles')
      .select('*')
      .eq('id', state.session.user.id)
      .maybeSingle();
    if (error) return showError(error);
    if (!profile) {
      if (retry < 2) {
        setTimeout(() => loadProfile(retry + 1), 1500);
        return;
      }
      showStatus('Profile not found', 'Your profile could not be loaded. Contact an administrator.');
      return;
    }
    state.profile = profile;
    await claimReferral();
    if (profile.verification_status === 'pending') {
      showStatus('Verification pending', 'An administrator must verify your worker account before you can access leads or payouts.');
      return;
    }
    if (profile.verification_status === 'rejected') {
      showStatus('Application not approved', 'Contact an administrator if you believe this is a mistake.');
      return;
    }
    if (profile.verification_status !== 'verified') {
      showStatus('Access unavailable', 'Your account is not verified.');
      return;
    }
    if (profile.user_role !== 'admin') {
      showStatus('Admin access required', 'This site is restricted to administrators.');
      $('status-message').innerHTML = 'This site is restricted to administrators. Please use <a href="../internal/">the worker portal</a>.';
      return;
    }
    await loadDashboard();
  }

  async function claimReferral() {
    if (!state.referralCode || state.referralClaimed || !state.session) return;
    const { error } = await state.client.rpc('claim_referral', { p_code: state.referralCode });
    if (!error) state.referralClaimed = true;
    else console.error(error);
  }

  async function loadDashboard() {
    showPanel('dashboard');
    const role = state.profile.user_role;
    setText('dashboard-title', role === 'admin' ? 'Admin operations' : role === 'marketer' ? 'Marketer workspace' : 'Developer workspace');
    setText('dashboard-subtitle', `Signed in as ${state.profile.full_name || state.session.user.email} (${role})`);
    setText('payout-schedule', 'Payout review: 1st and 15th. Verified payments from the 1st–14th are scheduled for the 15th; payments from the 15th–month end are scheduled for the 1st of the next month.');
    $('admin-content').classList.add('hidden');
    $('marketer-content').classList.add('hidden');
    $('developer-content').classList.add('hidden');

    try {
      if (role === 'admin') await loadAdmin();
      else if (role === 'marketer') await loadMarketer();
      else await loadDeveloper();
    } catch (error) {
      showError(error);
    }
  }

  async function fetchAll() {
    const tables = ['profiles', 'leads', 'sales', 'payments', 'commissions', 'payouts', 'clients', 'batches', 'projects', 'developer_payments', 'referrals', 'referral_commissions', 'qualifications'];
    const results = await Promise.all(
      tables.map((table) => state.client.from(table).select('*').order('created_at', { ascending: false }))
    );
    const data = {};
    results.forEach((result, index) => {
      if (result.error) throw result.error;
      data[tables[index]] = result.data || [];
    });
    return data;
  }

  async function loadAdmin() {
    const data = await fetchAll();
    state.profiles = data.profiles;
    state.leads = data.leads;
    state.sales = data.sales;
    state.payments = data.payments;
    state.commissions = data.commissions;
    state.payouts = data.payouts;
    state.clients = data.clients;
    state.batches = data.batches;
    state.projects = data.projects;
    state.developerPayments = data.developer_payments;
    state.referrals = data.referrals;
    state.referralCommissions = data.referral_commissions;
    state.qualifications = data.qualifications;
    $('admin-content').classList.remove('hidden');
    $('admin-content').innerHTML = adminHtml();
  }

  async function loadMarketer() {
    state.profiles = [state.profile];
    const [leads, sales, commissions, payouts, clients, projects] = await Promise.all([
      state.client.from('leads').select('*').order('created_at', { ascending: false }),
      state.client.from('sales').select('*').order('created_at', { ascending: false }),
      state.client.from('commissions').select('*').order('created_at', { ascending: false }),
      state.client.from('payouts').select('*').order('created_at', { ascending: false }),
      state.client.from('clients').select('*').order('created_at', { ascending: false }),
      state.client.from('projects').select('*').order('created_at', { ascending: false })
    ]);
    [leads, sales, commissions, payouts, clients, projects].forEach((result) => {
      if (result.error) throw result.error;
    });
    state.leads = leads.data || [];
    state.sales = sales.data || [];
    state.commissions = commissions.data || [];
    state.payouts = payouts.data || [];
    state.clients = clients.data || [];
    state.projects = projects.data || [];
    $('marketer-content').classList.remove('hidden');
    $('marketer-content').innerHTML = marketerHtml();
  }

  async function loadDeveloper() {
    state.profiles = [state.profile];
    const [projects, payments, clients] = await Promise.all([
      state.client.from('projects').select('*').order('created_at', { ascending: false }),
      state.client.from('developer_payments').select('*').order('created_at', { ascending: false }),
      state.client.from('clients').select('*').order('created_at', { ascending: false })
    ]);
    [projects, payments, clients].forEach((result) => {
      if (result.error) throw result.error;
    });
    state.projects = projects.data || [];
    state.developerPayments = payments.data || [];
    state.clients = clients.data || [];
    $('developer-content').classList.remove('hidden');
    $('developer-content').innerHTML = developerHtml();
  }

  function profileLabel(profile) {
    return `${profile.full_name || 'Worker'} (${profile.email || profile.id})`;
  }

  function profileName(id) {
    if (!id) return 'Unassigned';
    const profile = state.profiles.find((item) => item.id === id);
    return profile ? profileLabel(profile) : id;
  }

  function marketers() {
    return state.profiles.filter((profile) => profile.user_role === 'marketer' && profile.verification_status === 'verified');
  }

  function options(items, valueKey, labelFn, selectedValue, placeholder) {
    const placeholderText = placeholder || 'Select';
    return `<option value="">${esc(placeholderText)}</option>` + items.map((item) => {
      const selected = String(item[valueKey] || '') === String(selectedValue || '') ? 'selected' : '';
      return `<option value="${esc(item[valueKey])}" ${selected}>${esc(labelFn(item))}</option>`;
    }).join('');
  }

  function roleOptions(selected) {
    return ['admin', 'marketer', 'developer'].map((role) => `<option value="${role}" ${role === selected ? 'selected' : ''}>${role}</option>`).join('');
  }

  function verificationOptions(selected) {
    return ['pending', 'verified', 'rejected'].map((status) => `<option value="${status}" ${status === selected ? 'selected' : ''}>${status}</option>`).join('');
  }

  function leadStatusOptions(selected) {
    return ['new', 'contacted', 'interested', 'proposal_sent', 'negotiation', 'won', 'lost'].map((status) => `<option value="${status}" ${status === selected ? 'selected' : ''}>${status}</option>`).join('');
  }

  function methodOptions(selected) {
    return ['M-Pesa', 'Bank', 'BTC'].map((method) => `<option value="${method}" ${method === selected ? 'selected' : ''}>${method}</option>`).join('');
  }

  function leadCard(lead) {
    const isAdmin = state.profile.user_role === 'admin';
    return `
      <div class="row-card" data-lead-row="${esc(lead.id)}">
        <h3>${esc(lead.customer_name)}</h3>
        <p class="muted">${esc(lead.phone || '')} ${esc(lead.town || '')} · ${esc(lead.service || '')}</p>
        <div class="grid">
          ${isAdmin ? `<div class="field"><label>Assigned marketer</label><select name="assigned_marketer_id">${options(marketers(), 'id', profileLabel, lead.assigned_marketer_id, 'Unassigned')}</select></div>` : ''}
          <div class="field"><label>Status</label><select name="status">${leadStatusOptions(lead.status)}</select></div>
          <div class="field"><label>Follow-up date</label><input type="date" name="follow_up_date" value="${esc(lead.follow_up_date || '')}"></div>
        </div>
        <div class="row-actions"><button type="button" data-action="save-lead" data-id="${esc(lead.id)}">Save lead</button></div>
      </div>`;
  }

  function paymentCard(payment) {
    const sale = state.sales.find((item) => item.id === payment.sale_id);
    return `
      <div class="row-card">
        <h3>${esc(sale ? sale.customer_name : 'Sale')} · ${money(payment.amount)}</h3>
        <p class="muted">${esc(payment.method)} · ${esc(payment.verification_status)} · ${esc(payment.transaction_reference || '')}</p>
        ${state.profile.user_role === 'admin' && payment.verification_status === 'pending' ? `<button type="button" data-action="verify-payment" data-id="${esc(payment.id)}">Verify payment</button>` : ''}
      </div>`;
  }

  function commissionTable(items, isAdmin) {
    if (!items.length) return '<p class="muted">No commissions yet.</p>';
    return `<div class="table-wrap"><table><thead><tr><th>Marketer</th><th>Amount</th><th>Payout date</th><th>Status</th>${isAdmin ? '<th></th>' : ''}</tr></thead><tbody>
      ${items.map((commission) => `<tr>
        <td>${esc(profileName(commission.marketer_id))}</td>
        <td>${money(commission.amount)}</td>
        <td>${esc(commission.payout_period_end)}</td>
        <td>${esc(commission.status)}</td>
        ${isAdmin ? `<td>${commission.status === 'scheduled' ? `<button type="button" data-action="mark-commission-paid" data-id="${esc(commission.id)}">Mark paid</button>` : ''}</td>` : ''}
      </tr>`).join('')}
    </tbody></table></div>`;
  }

  function payoutTable(items) {
    if (!items.length) return '<p class="muted">No payouts yet.</p>';
    return `<div class="table-wrap"><table><thead><tr><th>Marketer</th><th>Period</th><th>Amount</th><th>Method</th><th>Status</th><th>Reference</th></tr></thead><tbody>
      ${items.map((payout) => `<tr>
        <td>${esc(profileName(payout.marketer_id))}</td>
        <td>${esc(payout.period_start)} → ${esc(payout.period_end)}</td>
        <td>${money(payout.amount)}</td>
        <td>${esc(payout.method)}</td>
        <td>${esc(payout.status)}</td>
        <td>${esc(payout.transaction_reference || '')}</td>
      </tr>`).join('')}
    </tbody></table></div>`;
  }

  function salesTable(items) {
    if (!items.length) return '<p class="muted">No sales yet.</p>';
    return `<div class="table-wrap"><table><thead><tr><th>Customer</th><th>Amount</th><th>Date</th><th>Payment</th></tr></thead><tbody>
      ${items.map((sale) => `<tr><td>${esc(sale.customer_name)}</td><td>${money(sale.amount)}</td><td>${esc(sale.sale_date)}</td><td>${esc(sale.payment_status)}</td></tr>`).join('')}
    </tbody></table></div>`;
  }

  function projectStatusOptions(selected) {
    return ['not_started', 'pending', 'in_progress', 'delivered', 'completed', 'cancelled'].map((status) => `<option value="${status}" ${status === selected ? 'selected' : ''}>${status}</option>`).join('');
  }

  function clientName(id) {
    const client = state.clients.find((item) => item.id === id);
    return client ? client.company_name : 'Client';
  }

  function metricsHtml() {
    const projectCount = (status) => state.projects.filter((project) => project.status === status).length;
    const verifiedRevenue = state.sales.filter((sale) => sale.payment_status === 'verified').reduce((sum, sale) => sum + Number(sale.amount || 0), 0);
    const scheduledCommissions = state.commissions.filter((commission) => commission.status === 'scheduled').reduce((sum, commission) => sum + Number(commission.amount || 0), 0);
    const pendingDeveloperPayments = state.developerPayments.filter((payment) => payment.status === 'pending').reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const metrics = [
      ['Clients onboarded', state.clients.length],
      ['Projects not started', projectCount('not_started')],
      ['Projects pending', projectCount('pending')],
      ['Projects in progress', projectCount('in_progress')],
      ['Projects delivered', projectCount('delivered')],
      ['Projects completed', projectCount('completed')],
      ['Verified revenue', money(verifiedRevenue)],
      ['Scheduled commissions', money(scheduledCommissions)],
      ['Pending developer payments', money(pendingDeveloperPayments)]
    ];
    return `<section class="panel"><h2>CRM overview</h2><div class="grid">${metrics.map(([label, value]) => `<div class="row-card"><strong>${esc(label)}</strong><p>${esc(value)}</p></div>`).join('')}</div></section>`;
  }

  function clientTable(items) {
    if (!items.length) return '<p class="muted">No clients yet.</p>';
    return `<div class="table-wrap"><table><thead><tr><th>Company</th><th>Contact</th><th>Service</th><th>Status</th></tr></thead><tbody>
      ${items.map((client) => `<tr><td>${esc(client.company_name)}</td><td>${esc(client.contact_name || client.phone || '')}</td><td>${esc(client.service || '')}</td><td>${esc(client.status)}</td></tr>`).join('')}
    </tbody></table></div>`;
  }

  function batchTable(items) {
    if (!items.length) return '<p class="muted">No batches yet.</p>';
    return `<div class="table-wrap"><table><thead><tr><th>Batch</th><th>Dates</th><th>Status</th></tr></thead><tbody>
      ${items.map((batch) => `<tr><td>${esc(batch.name)}</td><td>${esc(batch.start_date || '')} → ${esc(batch.end_date || '')}</td><td>${esc(batch.status)}</td></tr>`).join('')}
    </tbody></table></div>`;
  }

  function projectCard(project, canUpdate) {
    return `
      <div class="row-card" data-project-row="${esc(project.id)}">
        <h3>${esc(project.title)}</h3>
        <p class="muted">${esc(clientName(project.client_id))} · ${esc(profileName(project.developer_id))}</p>
        <p>Project: ${money(project.amount)} · Developer payment: ${money(project.developer_amount)}</p>
        <div class="field"><label>Status</label><select name="status">${projectStatusOptions(project.status)}</select></div>
        ${canUpdate ? `<div class="row-actions"><button type="button" data-action="save-project" data-id="${esc(project.id)}">Save project</button></div>` : ''}
      </div>`;
  }

  function developerPaymentTable(items, isAdmin) {
    if (!items.length) return '<p class="muted">No developer payments yet.</p>';
    if (!isAdmin) {
      return `<div class="table-wrap"><table><thead><tr><th>Project</th><th>Amount</th><th>Method</th><th>Status</th><th>Reference</th></tr></thead><tbody>
        ${items.map((payment) => `<tr><td>${esc(clientName((state.projects.find((project) => project.id === payment.project_id) || {}).client_id))}</td><td>${money(payment.amount)}</td><td>${esc(payment.method || '')}</td><td>${esc(payment.status)}</td><td>${esc(payment.transaction_reference || '')}</td></tr>`).join('')}
      </tbody></table></div>`;
    }
    return items.map((payment) => `
      <div class="row-card" data-developer-payment-row="${esc(payment.id)}">
        <h3>${esc(clientName((state.projects.find((project) => project.id === payment.project_id) || {}).client_id))} · ${money(payment.amount)}</h3>
        <p class="muted">${esc(payment.status)}</p>
        <div class="grid">
          <div class="field"><label>Method</label><select name="method">${methodOptions(payment.method || 'M-Pesa')}</select></div>
          <div class="field"><label>Transaction reference</label><input name="reference" value="${esc(payment.transaction_reference || '')}"></div>
        </div>
        <div class="row-actions"><button type="button" data-action="mark-developer-payment-paid" data-id="${esc(payment.id)}">Mark paid</button></div>
      </div>`).join('');
  }

  function developerHtml() {
    return `
      <section class="panel"><h2>My assigned projects</h2>${state.projects.map((project) => projectCard(project, true)).join('') || '<p class="muted">No assigned projects yet.</p>'}</section>
      <section class="panel"><h2>My developer payments</h2>${developerPaymentTable(state.developerPayments, false)}</section>`;
  }

  function referralTable(items) {
    if (!items.length) return '<p class="muted">No referrals yet.</p>';
    return `<div class="table-wrap"><table><thead><tr><th>Referrer</th><th>Referred worker</th><th>Code</th><th>Status</th></tr></thead><tbody>
      ${items.map((referral) => `<tr><td>${esc(profileName(referral.referrer_id))}</td><td>${esc(referral.referred_id ? profileName(referral.referred_id) : 'Not claimed')}</td><td>${esc(referral.referral_code)}</td><td>${esc(referral.status)}</td></tr>`).join('')}
    </tbody></table></div>`;
  }

  function referralCommissionTable(items, isAdmin) {
    if (!items.length) return '<p class="muted">No referral commissions yet.</p>';
    if (!isAdmin) {
      return `<div class="table-wrap"><table><thead><tr><th>Referrer</th><th>Amount</th><th>Status</th><th>Earned</th></tr></thead><tbody>
        ${items.map((commission) => `<tr><td>${esc(profileName(commission.referrer_id))}</td><td>${money(commission.amount)}</td><td>${esc(commission.status)}</td><td>${esc(commission.earned_at)}</td></tr>`).join('')}
      </tbody></table></div>`;
    }
    return items.map((commission) => `
      <div class="row-card" data-referral-commission-row="${esc(commission.id)}">
        <h3>${esc(profileName(commission.referrer_id))} · ${money(commission.amount)}</h3>
        <p class="muted">Referred worker: ${esc(profileName(commission.referred_marketer_id))} · ${esc(commission.status)} · ${esc(commission.earned_at)}</p>
        <div class="grid">
          <div class="field"><label>Method</label><select name="method">${methodOptions(commission.method || 'M-Pesa')}</select></div>
          <div class="field"><label>Transaction reference</label><input name="reference" value="${esc(commission.transaction_reference || '')}"></div>
        </div>
        ${commission.status === 'earned' ? `<div class="row-actions"><button type="button" data-action="mark-referral-commission-paid" data-id="${esc(commission.id)}">Mark paid</button></div>` : ''}
      </div>`).join('');
  }

  function qualificationCard(qualification) {
    return `
      <div class="row-card" data-qualification-row="${esc(qualification.id)}">
        <h3>${esc(profileName(qualification.profile_id))}</h3>
        <p class="muted">${esc(qualification.campaign_link || '')} · Followers: ${esc(qualification.follower_count ?? '')} · ${esc(qualification.availability_hours)}h/week</p>
        <div class="grid">
          <div class="field"><label>Analytics</label><select name="analytics_status">${['pending', 'verified', 'rejected'].map((status) => `<option value="${status}" ${status === qualification.analytics_status ? 'selected' : ''}>${status}</option>`).join('')}</select></div>
          <div class="field"><label>Qualification</label><select name="qualification_status">${['pending', 'qualified', 'rejected'].map((status) => `<option value="${status}" ${status === qualification.qualification_status ? 'selected' : ''}>${status}</option>`).join('')}</select></div>
          <div class="field"><label>Assigned product</label><input name="assigned_product" value="${esc(qualification.assigned_product || '')}"></div>
          <div class="field"><label>Playbook</label><select name="playbook_status">${['not_assigned', 'assigned', 'completed'].map((status) => `<option value="${status}" ${status === qualification.playbook_status ? 'selected' : ''}>${status}</option>`).join('')}</select></div>
        </div>
        <div class="row-actions"><button type="button" data-action="save-qualification" data-id="${esc(qualification.id)}">Save review</button></div>
      </div>`;
  }

  function onboardingCard(client) {
    const booleanOptions = (selected) => `<option value="true" ${selected ? 'selected' : ''}>Yes</option><option value="false" ${!selected ? 'selected' : ''}>No</option>`;
    return `
      <div class="row-card" data-onboarding-row="${esc(client.id)}">
        <h3>${esc(client.company_name)}</h3>
        <div class="grid">
          <div class="field"><label>Contract signed</label><select name="contract_signed">${booleanOptions(client.contract_signed)}</select></div>
          <div class="field"><label>Payment verified</label><select name="payment_verified">${booleanOptions(client.payment_verified)}</select></div>
          <div class="field"><label>Product selected</label><input name="product_selected" value="${esc(client.product_selected || '')}"></div>
          <div class="field"><label>Onboarding</label><select name="onboarding_status">${['not_started', 'pending', 'in_progress', 'completed'].map((status) => `<option value="${status}" ${status === client.onboarding_status ? 'selected' : ''}>${status}</option>`).join('')}</select></div>
          <div class="field"><label>Paperwork</label><select name="paperwork_status">${['not_started', 'pending', 'completed'].map((status) => `<option value="${status}" ${status === client.paperwork_status ? 'selected' : ''}>${status}</option>`).join('')}</select></div>
        </div>
        <div class="row-actions"><button type="button" data-action="save-onboarding" data-id="${esc(client.id)}">Save onboarding</button></div>
      </div>`;
  }

  function adminHtml() {
    return `
      ${metricsHtml()}
      <section class="panel">
        <h2>Workers</h2>
        <p class="muted">Verify workers before they can access operational data.</p>
        ${state.profiles.map((profile) => `
          <div class="row-card" data-worker-row="${esc(profile.id)}">
            <h3>${esc(profile.full_name || 'Worker')}</h3>
            <p class="muted">${esc(profile.email || profile.id)}</p>
            <div class="grid">
              <div class="field"><label>Role</label><select name="user_role">${roleOptions(profile.user_role)}</select></div>
              <div class="field"><label>Verification</label><select name="verification_status">${verificationOptions(profile.verification_status)}</select></div>
            </div>
            <div class="row-actions"><button type="button" data-action="save-worker" data-id="${esc(profile.id)}">Save worker</button></div>
          </div>`).join('')}
      </section>

      <section class="panel">
        <h2>Assign agency leads</h2>
        <form id="add-lead-form" class="grid">
          <div class="field"><label>Customer name</label><input name="customer_name" required></div>
          <div class="field"><label>Phone</label><input name="phone"></div>
          <div class="field"><label>Town</label><input name="town"></div>
          <div class="field"><label>Required service</label><input name="service"></div>
          <div class="field"><label>Assigned marketer</label><select name="assigned_marketer_id">${options(marketers(), 'id', profileLabel, '', 'Unassigned')}</select></div>
          <div class="field"><button type="submit">Add lead</button></div>
        </form>
        ${state.leads.map(leadCard).join('') || '<p class="muted">No leads yet.</p>'}
      </section>

      <section class="panel">
        <h2>Payments</h2>
        <form id="add-payment-form" class="grid">
          <div class="field"><label>Sale</label><select name="sale_id" required>${options(state.sales, 'id', (sale) => `${sale.customer_name} — ${money(sale.amount)}`, '', 'Select sale')}</select></div>
          <div class="field"><label>Amount</label><input name="amount" type="number" min="0" step="0.01" required></div>
          <div class="field"><label>Method</label><select name="method">${methodOptions('M-Pesa')}</select></div>
          <div class="field"><label>Transaction reference</label><input name="reference"></div>
          <div class="field"><button type="submit">Add payment</button></div>
        </form>
        ${state.payments.map(paymentCard).join('') || '<p class="muted">No payments yet.</p>'}
      </section>

      <section class="panel">
        <h2>Commissions</h2>
        ${commissionTable(state.commissions, true)}
      </section>

      <section class="panel">
        <h2>Payouts</h2>
        <form id="add-payout-form" class="grid">
          <div class="field"><label>Marketer</label><select name="marketer_id" required>${options(marketers(), 'id', profileLabel, '', 'Select marketer')}</select></div>
          <div class="field"><label>Period start</label><input name="period_start" type="date" required></div>
          <div class="field"><label>Period end</label><input name="period_end" type="date" required></div>
          <div class="field"><label>Amount</label><input name="amount" type="number" min="0" step="0.01" required></div>
          <div class="field"><label>Method</label><select name="method">${methodOptions('M-Pesa')}</select></div>
          <div class="field"><label>Transaction reference</label><input name="reference"></div>
          <div class="field"><button type="submit">Record payout</button></div>
        </form>
        ${payoutTable(state.payouts)}
      </section>

      <section class="panel">
        <h2>Clients</h2>
        <form id="add-client-form" class="grid">
          <div class="field"><label>Company name</label><input name="company_name" required></div>
          <div class="field"><label>Contact name</label><input name="contact_name"></div>
          <div class="field"><label>Phone</label><input name="phone"></div>
          <div class="field"><label>Email</label><input name="email" type="email"></div>
          <div class="field"><label>Town</label><input name="town"></div>
          <div class="field"><label>Service</label><input name="service"></div>
          <div class="field"><label>Lead</label><select name="lead_id">${options(state.leads, 'id', (lead) => lead.customer_name, '', 'Select lead')}</select></div>
          <div class="field"><label>Sale</label><select name="sale_id">${options(state.sales, 'id', (sale) => `${sale.customer_name} — ${money(sale.amount)}`, '', 'Select sale')}</select></div>
          <div class="field"><label>Marketer</label><select name="marketer_id">${options(marketers(), 'id', profileLabel, '', 'Unassigned')}</select></div>
          <div class="field"><button type="submit">Add client</button></div>
        </form>
        ${clientTable(state.clients)}
      </section>

      <section class="panel">
        <h2>Batches</h2>
        <form id="add-batch-form" class="grid">
          <div class="field"><label>Batch name</label><input name="name" required></div>
          <div class="field"><label>Start date</label><input name="start_date" type="date"></div>
          <div class="field"><label>End date</label><input name="end_date" type="date"></div>
          <div class="field"><label>Status</label><select name="status"><option value="planned">planned</option><option value="active">active</option><option value="completed">completed</option><option value="cancelled">cancelled</option></select></div>
          <div class="field"><button type="submit">Add batch</button></div>
        </form>
        ${batchTable(state.batches)}
      </section>

      <section class="panel">
        <h2>Projects</h2>
        <form id="add-project-form" class="grid">
          <div class="field"><label>Client</label><select name="client_id" required>${options(state.clients, 'id', (client) => client.company_name, '', 'Select client')}</select></div>
          <div class="field"><label>Batch</label><select name="batch_id">${options(state.batches, 'id', (batch) => batch.name, '', 'No batch')}</select></div>
          <div class="field"><label>Marketer</label><select name="marketer_id">${options(marketers(), 'id', profileLabel, '', 'Unassigned')}</select></div>
          <div class="field"><label>Developer</label><select name="developer_id">${options(state.profiles.filter((profile) => profile.user_role === 'developer' && profile.verification_status === 'verified'), 'id', profileLabel, '', 'Unassigned')}</select></div>
          <div class="field"><label>Project title</label><input name="title" required></div>
          <div class="field"><label>Description</label><input name="description"></div>
          <div class="field"><label>Project amount</label><input name="amount" type="number" min="0" step="0.01" required></div>
          <div class="field"><label>Developer amount</label><input name="developer_amount" type="number" min="0" step="0.01" required></div>
          <div class="field"><label>Status</label><select name="status">${projectStatusOptions('not_started')}</select></div>
          <div class="field"><button type="submit">Add project</button></div>
        </form>
        ${state.projects.map((project) => projectCard(project, true)).join('') || '<p class="muted">No projects yet.</p>'}
      </section>

      <section class="panel">
        <h2>Developer payments</h2>
        ${developerPaymentTable(state.developerPayments, true)}
      </section>

      <section class="panel">
        <h2>Referrals</h2>
        ${referralTable(state.referrals)}
      </section>

      <section class="panel">
        <h2>Referral commissions — 5%</h2>
        ${referralCommissionTable(state.referralCommissions, true)}
      </section>

      <section class="panel">
        <h2>Qualifications</h2>
        ${state.qualifications.map(qualificationCard).join('') || '<p class="muted">No qualification submissions yet.</p>'}
      </section>

      <section class="panel">
        <h2>Client onboarding</h2>
        ${state.clients.map(onboardingCard).join('') || '<p class="muted">No clients yet.</p>'}
      </section>`;
  }

  function marketerHtml() {
    return `
      <section class="panel">
        <h2>My assigned leads</h2>
        ${state.leads.map(leadCard).join('') || '<p class="muted">No assigned leads yet.</p>'}
      </section>
      <section class="panel">
        <h2>My clients</h2>
        ${clientTable(state.clients)}
      </section>
      <section class="panel">
        <h2>My projects</h2>
        ${state.projects.map((project) => projectCard(project, false)).join('') || '<p class="muted">No assigned projects yet.</p>'}
      </section>
      <section class="panel">
        <h2>Record a sale</h2>
        <form id="add-sale-form" class="grid">
          <div class="field"><label>Lead</label><select name="lead_id">${options(state.leads, 'id', (lead) => lead.customer_name, '', 'Select lead')}</select></div>
          <div class="field"><label>Customer name</label><input name="customer_name" required></div>
          <div class="field"><label>Amount</label><input name="amount" type="number" min="0" step="0.01" required></div>
          <div class="field"><label>Sale date</label><input name="sale_date" type="date" value="${new Date().toISOString().slice(0, 10)}" required></div>
          <div class="field"><button type="submit">Add sale</button></div>
        </form>
      </section>
      <section class="panel"><h2>My sales</h2>${salesTable(state.sales)}</section>
      <section class="panel"><h2>My commissions</h2>${commissionTable(state.commissions, false)}</section>
      <section class="panel"><h2>My payouts</h2>${payoutTable(state.payouts)}</section>`;
  }

  async function handleAuth() {
    const email = $('email').value.trim().toLowerCase();
    const adminEmail = String((window.SUPABASE_CONFIG || {}).adminEmail || '').trim().toLowerCase();
    if (!email || (adminEmail && email !== adminEmail)) {
      $('auth-message').textContent = 'This site is restricted to the administrator account.';
      return;
    }
    const { error } = await state.client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false }
    });
    if (error) {
      $('auth-message').textContent = error.message || 'Unable to send a login code. Please try again.';
      return;
    }
    otpEmail = email;
    $('otp-email').textContent = email;
    $('auth-form').classList.add('hidden');
    $('otp-form').classList.remove('hidden');
    $('auth-message').textContent = 'Check your email for your 6-digit code. It expires after 1 hour.';
    $('otp').value = '';
    $('otp').focus();
  }

  async function handleOtp() {
    const token = $('otp').value.trim();
    if (!/^\d{6}$/.test(token)) {
      $('auth-message').textContent = 'Enter the 6-digit code from your email.';
      return;
    }
    const { data, error } = await state.client.auth.verifyOtp({ email: otpEmail, token, type: 'email' });
    if (error || !data.session) {
      const message = error && /expired|invalid/i.test(error.message)
        ? 'That code is invalid or expired. Request a new code below.'
        : (error?.message || 'Unable to verify the code. Request a new code and try again.');
      $('auth-message').textContent = message;
      return;
    }
    state.session = data.session;
    await loadProfile();
  }

  async function resendLoginCode() {
    if (!otpEmail) return backToEmail();
    const { error } = await state.client.auth.signInWithOtp({
      email: otpEmail,
      options: { shouldCreateUser: false }
    });
    if (error) {
      $('auth-message').textContent = error.message || 'Unable to send another code. Please wait a minute and try again.';
      return;
    }
    $('otp').value = '';
    $('auth-message').textContent = 'A new code was sent. The previous code is no longer valid.';
  }

  function backToEmail() {
    otpEmail = '';
    $('otp-form').classList.add('hidden');
    $('auth-form').classList.remove('hidden');
    $('auth-message').textContent = '';
    $('email').focus();
  }

  async function signOut() {
    await state.client.auth.signOut();
    state.session = null;
    state.profile = null;
    showAuth('signin');
  }

  async function saveWorker(id) {
    const row = document.querySelector(`[data-worker-row="${id}"]`);
    const updates = {
      user_role: row.querySelector('[name="user_role"]').value,
      verification_status: row.querySelector('[name="verification_status"]').value,
      updated_at: new Date().toISOString()
    };
    const { error } = await state.client.from('profiles').update(updates).eq('id', id);
    if (error) return showError(error);
    await loadDashboard();
  }

  async function saveLead(id) {
    const row = document.querySelector(`[data-lead-row="${id}"]`);
    const updates = {
      status: row.querySelector('[name="status"]').value,
      follow_up_date: row.querySelector('[name="follow_up_date"]').value || null,
      updated_at: new Date().toISOString()
    };
    if (state.profile.user_role === 'admin') {
      updates.assigned_marketer_id = row.querySelector('[name="assigned_marketer_id"]').value || null;
    }
    const { error } = await state.client.from('leads').update(updates).eq('id', id);
    if (error) return showError(error);
    await loadDashboard();
  }

  async function verifyPayment(id) {
    const { error } = await state.client.from('payments').update({
      verification_status: 'verified',
      verified_by: state.session.user.id,
      verified_at: new Date().toISOString()
    }).eq('id', id);
    if (error) return showError(error);
    await loadDashboard();
  }

  async function markCommissionPaid(id) {
    const { error } = await state.client.from('commissions').update({
      status: 'paid',
      paid_at: new Date().toISOString()
    }).eq('id', id);
    if (error) return showError(error);
    await loadDashboard();
  }

  async function addLead(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const { error } = await state.client.from('leads').insert({
      customer_name: data.customer_name,
      phone: data.phone || null,
      town: data.town || null,
      service: data.service || null,
      assigned_marketer_id: data.assigned_marketer_id || null
    });
    if (error) return showError(error);
    await loadDashboard();
  }

  async function addPayment(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const { error } = await state.client.from('payments').insert({
      sale_id: data.sale_id,
      amount: Number(data.amount),
      method: data.method,
      transaction_reference: data.reference || null,
      verification_status: 'pending'
    });
    if (error) return showError(error);
    await loadDashboard();
  }

  async function addPayout(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const { error } = await state.client.from('payouts').insert({
      marketer_id: data.marketer_id,
      period_start: data.period_start,
      period_end: data.period_end,
      amount: Number(data.amount),
      method: data.method,
      transaction_reference: data.reference || null,
      status: 'pending'
    });
    if (error) return showError(error);
    await loadDashboard();
  }

  async function addSale(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const { error } = await state.client.from('sales').insert({
      lead_id: data.lead_id || null,
      marketer_id: state.session.user.id,
      customer_name: data.customer_name,
      amount: Number(data.amount),
      sale_date: data.sale_date,
      payment_status: 'unpaid'
    });
    if (error) return showError(error);
    await loadDashboard();
  }

  async function addClient(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const { error } = await state.client.from('clients').insert({
      company_name: data.company_name,
      contact_name: data.contact_name || null,
      phone: data.phone || null,
      email: data.email || null,
      town: data.town || null,
      service: data.service || null,
      lead_id: data.lead_id || null,
      sale_id: data.sale_id || null,
      marketer_id: data.marketer_id || null
    });
    if (error) return showError(error);
    await loadDashboard();
  }

  async function addBatch(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const { error } = await state.client.from('batches').insert({
      name: data.name,
      start_date: data.start_date || null,
      end_date: data.end_date || null,
      status: data.status
    });
    if (error) return showError(error);
    await loadDashboard();
  }

  async function addProject(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const { error } = await state.client.from('projects').insert({
      client_id: data.client_id,
      batch_id: data.batch_id || null,
      marketer_id: data.marketer_id || null,
      developer_id: data.developer_id || null,
      title: data.title,
      description: data.description || null,
      amount: Number(data.amount),
      developer_amount: Number(data.developer_amount),
      status: data.status
    });
    if (error) return showError(error);
    await loadDashboard();
  }

  async function saveProject(id) {
    const row = document.querySelector(`[data-project-row="${id}"]`);
    const { error } = await state.client.from('projects').update({
      status: row.querySelector('[name="status"]').value,
      updated_at: new Date().toISOString()
    }).eq('id', id);
    if (error) return showError(error);
    await loadDashboard();
  }

  async function markDeveloperPaymentPaid(id) {
    const row = document.querySelector(`[data-developer-payment-row="${id}"]`);
    const { error } = await state.client.from('developer_payments').update({
      status: 'paid',
      method: row.querySelector('[name="method"]').value,
      transaction_reference: row.querySelector('[name="reference"]').value || null,
      paid_at: new Date().toISOString()
    }).eq('id', id);
    if (error) return showError(error);
    await loadDashboard();
  }

  async function markReferralCommissionPaid(id) {
    const row = document.querySelector(`[data-referral-commission-row="${id}"]`);
    const { error } = await state.client.from('referral_commissions').update({
      status: 'paid',
      method: row.querySelector('[name="method"]').value,
      transaction_reference: row.querySelector('[name="reference"]').value || null,
      paid_at: new Date().toISOString()
    }).eq('id', id);
    if (error) return showError(error);
    await loadDashboard();
  }

  async function saveQualification(id) {
    const row = document.querySelector(`[data-qualification-row="${id}"]`);
    const { error } = await state.client.from('qualifications').update({
      analytics_status: row.querySelector('[name="analytics_status"]').value,
      qualification_status: row.querySelector('[name="qualification_status"]').value,
      assigned_product: row.querySelector('[name="assigned_product"]').value || null,
      playbook_status: row.querySelector('[name="playbook_status"]').value,
      reviewed_by: state.session.user.id,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).eq('id', id);
    if (error) return showError(error);
    await loadDashboard();
  }

  async function saveOnboarding(id) {
    const row = document.querySelector(`[data-onboarding-row="${id}"]`);
    const { error } = await state.client.from('clients').update({
      contract_signed: row.querySelector('[name="contract_signed"]').value === 'true',
      payment_verified: row.querySelector('[name="payment_verified"]').value === 'true',
      product_selected: row.querySelector('[name="product_selected"]').value || null,
      onboarding_status: row.querySelector('[name="onboarding_status"]').value,
      paperwork_status: row.querySelector('[name="paperwork_status"]').value
    }).eq('id', id);
    if (error) return showError(error);
    await loadDashboard();
  }

  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (!['auth-form', 'otp-form', 'add-lead-form', 'add-payment-form', 'add-payout-form', 'add-sale-form', 'add-client-form', 'add-batch-form', 'add-project-form'].includes(form.id)) return;
    event.preventDefault();
    try {
      if (form.id === 'auth-form') await handleAuth();
      else if (form.id === 'otp-form') await handleOtp();
      else if (form.id === 'add-lead-form') await addLead(form);
      else if (form.id === 'add-payment-form') await addPayment(form);
      else if (form.id === 'add-payout-form') await addPayout(form);
      else if (form.id === 'add-sale-form') await addSale(form);
      else if (form.id === 'add-client-form') await addClient(form);
      else if (form.id === 'add-batch-form') await addBatch(form);
      else if (form.id === 'add-project-form') await addProject(form);
    } catch (error) {
      showError(error);
    }
  });

  document.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    try {
      if (button.id === 'toggle-auth') showAuth(authMode === 'signin' ? 'signup' : 'signin');
      else if (button.id === 'resend-otp') await resendLoginCode();
      else if (button.id === 'back-to-email') backToEmail();
      else if (button.id === 'sign-out' || button.id === 'sign-out-2') await signOut();
      else if (button.dataset.action === 'save-worker') await saveWorker(button.dataset.id);
      else if (button.dataset.action === 'save-lead') await saveLead(button.dataset.id);
      else if (button.dataset.action === 'verify-payment') await verifyPayment(button.dataset.id);
      else if (button.dataset.action === 'mark-commission-paid') await markCommissionPaid(button.dataset.id);
      else if (button.dataset.action === 'save-project') await saveProject(button.dataset.id);
      else if (button.dataset.action === 'mark-developer-payment-paid') await markDeveloperPaymentPaid(button.dataset.id);
      else if (button.dataset.action === 'mark-referral-commission-paid') await markReferralCommissionPaid(button.dataset.id);
      else if (button.dataset.action === 'save-qualification') await saveQualification(button.dataset.id);
      else if (button.dataset.action === 'save-onboarding') await saveOnboarding(button.dataset.id);
    } catch (error) {
      showError(error);
    }
  });

  init();
})();
