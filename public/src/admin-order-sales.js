// Admin Sales Orders & Picker Dispatch Component (/admin/order/sales)
// Roles: admin / manager / incharger (incharge) — Picker-only operations
const AdminOrderSales = {
  template: `
    <div class="container-fluid my-4">
      <!-- Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
        <div>
          <nav aria-label="breadcrumb">
            <ol class="breadcrumb mb-1 small">
              <li class="breadcrumb-item"><router-link to="/admin">Dashboard</router-link></li>
              <li class="breadcrumb-item active">Sales Orders (Picker Operations)</li>
            </ol>
          </nav>
          <h3 class="fw-bold mb-0 text-dark">
            <i class="bi bi-box-seam-fill text-success me-2"></i> Sales Orders &mdash; Picker Dispatch
          </h3>
          <p class="text-muted small mb-0">
            Admin / Manager / Incharger &bull; Picker-only control: 1) Assign &bull; 2) Picking &bull; 3) Packing &bull; 4) Bin Placed &bull; 5) Cancel &bull; 6) Transfer to Other Picker
          </p>
        </div>

        <div class="d-flex flex-wrap gap-2">
          <router-link v-if="canAccessRiders" to="/admin/order/sales/riders" class="btn btn-outline-primary btn-sm fw-bold">
            <i class="bi bi-bicycle me-1"></i> Riders Dispatch
          </router-link>
          <router-link to="/admin/sales-return" class="btn btn-outline-danger btn-sm fw-bold">
            <i class="bi bi-arrow-return-left me-1"></i> Sales Returns
          </router-link>
          <button class="btn btn-outline-primary btn-sm fw-bold" @click="openQuickStaffModal">
            <i class="bi bi-person-plus me-1"></i> Add Picker
          </button>
          <button class="btn btn-warning btn-sm fw-bold text-dark" @click="autoAssignAll" :disabled="busy">
            <i class="bi bi-lightning-charge-fill me-1"></i> Auto-Assign Free Pickers
          </button>
          <button class="btn btn-dark btn-sm fw-bold" @click="fetchOrders" :disabled="loading">
            <i class="bi bi-arrow-clockwise me-1"></i> Refresh
          </button>
          <router-link to="/admin" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-arrow-left"></i>
          </router-link>
        </div>
      </div>

      <!-- Access Guard -->
      <div v-if="!canManagePickers" class="alert alert-danger shadow-sm">
        <i class="bi bi-shield-lock-fill me-2"></i>
        Access Denied. Only <strong>Admin</strong>, <strong>Manager</strong>, or <strong>Incharger</strong> can manage picker operations on <code>/admin/order/sales</code>.
      </div>

      <template v-else>
        <!-- Alert Banner -->
        <div v-if="alertMsg" class="alert alert-dismissible fade show shadow-sm" :class="alertType === 'error' ? 'alert-danger' : 'alert-success'">
          <i class="bi me-2" :class="alertType === 'error' ? 'bi-exclamation-triangle-fill' : 'bi-check-circle-fill'"></i>
          {{ alertMsg }}
          <button type="button" class="btn-close" @click="alertMsg = ''"></button>
        </div>

        <!-- KPI Summary Cards -->
        <div class="row g-2 mb-3">
          <div class="col-6 col-md-2">
            <div class="card border-0 shadow-sm p-2 px-3 bg-white">
              <small class="text-muted fw-bold x-small text-uppercase">Total Orders</small>
              <h4 class="fw-bold text-dark mb-0">{{ summary.total }}</h4>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="card border-0 shadow-sm p-2 px-3 bg-white">
              <small class="text-muted fw-bold x-small text-uppercase">Placed / New</small>
              <h4 class="fw-bold text-primary mb-0">{{ summary.placed }}</h4>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="card border-0 shadow-sm p-2 px-3 bg-white">
              <small class="text-muted fw-bold x-small text-uppercase">Picking / Packing</small>
              <h4 class="fw-bold text-info mb-0">{{ summary.picking }}</h4>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="card border-0 shadow-sm p-2 px-3 bg-white">
              <small class="text-muted fw-bold x-small text-uppercase">Needs Picker</small>
              <h4 class="fw-bold text-danger mb-0">{{ summary.unassignedPicker }}</h4>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="card border-0 shadow-sm p-2 px-3 bg-white">
              <small class="text-muted fw-bold x-small text-uppercase">Delivered</small>
              <h4 class="fw-bold text-success mb-0">{{ summary.delivered }}</h4>
            </div>
          </div>
          <div class="col-6 col-md-2">
            <div class="card border-0 shadow-sm p-2 px-3 bg-white">
              <small class="text-muted fw-bold x-small text-uppercase">Cancelled</small>
              <h4 class="fw-bold text-secondary mb-0">{{ summary.cancelled }}</h4>
            </div>
          </div>
        </div>

        <!-- Search & Filters -->
        <div class="card border-0 shadow-sm mb-3">
          <div class="card-body p-2">
            <div class="row g-2 align-items-center">
              <div class="col-md-5">
                <div class="input-group input-group-sm">
                  <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
                  <input v-model="search" @keyup.enter="fetchOrders" class="form-control" placeholder="Search Order #, Customer, Phone, Picker, Item...">
                </div>
              </div>
              <div class="col-md-3">
                <select v-model="filterStatus" @change="fetchOrders" class="form-select form-select-sm">
                  <option value="ALL">All Statuses</option>
                  <option value="PLACED">PLACED</option>
                  <option value="PICKING">PICKING</option>
                  <option value="PACKING">PACKING</option>
                  <option value="BIN_PLACED">BIN_PLACED</option>
                  <option value="ASSIGNED">RIDER ASSIGNED</option>
                  <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY</option>
                  <option value="DELIVERED">DELIVERED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
              <div class="col-md-2">
                <select v-model="filterAssignment" @change="fetchOrders" class="form-select form-select-sm">
                  <option value="ALL">All Picker Filters</option>
                  <option value="UNASSIGNED_PICKER">Unassigned Picker</option>
                  <option value="AUTO">Auto Assigned</option>
                  <option value="MANUAL">Manual Assigned</option>
                </select>
              </div>
              <div class="col-md-2">
                <select v-model="filterStore" @change="fetchOrders" class="form-select form-select-sm">
                  <option value="ALL">All Stores</option>
                  <option v-for="s in stores" :key="s.storeId" :value="s.storeId">{{ s.storeName }}</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <!-- Sales Orders Table (Picker Only Actions) -->
        <div class="card border-0 shadow-sm overflow-hidden">
          <div class="card-header bg-dark text-white d-flex justify-content-between align-items-center py-2">
            <span class="fw-bold small"><i class="bi bi-table me-2"></i> Customer Orders &mdash; Picker Queue ({{ orders.length }})</span>
            <span class="x-small text-white-50">Active Pickers: {{ pickers.length }}</span>
          </div>

          <div v-if="loading && orders.length === 0" class="text-center py-5">
            <div class="spinner-border text-success"></div>
            <p class="small text-muted mt-2">Loading sales orders...</p>
          </div>

          <div v-else-if="orders.length === 0" class="text-center py-5 text-muted">
            <i class="bi bi-inbox fs-1 d-block mb-2"></i>
            <h6>No matching sales orders found</h6>
          </div>

          <div v-else class="table-responsive">
            <table class="table table-hover align-middle mb-0 small">
              <thead class="table-light">
                <tr>
                  <th class="ps-3">Order</th>
                  <th>Customer</th>
                  <th>Items &amp; Amount</th>
                  <th>Status &amp; Dispatch Bin</th>
                  <th>Assigned Picker</th>
                  <th class="text-end pe-3">Picker Options (1-6)</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="o in orders" :key="o.orderId">
                  <td class="ps-3">
                    <div class="fw-bold text-primary">{{ o.orderNo }}</div>
                    <div class="x-small text-muted">#{{ o.orderId }} &bull; {{ formatDate(o.createdAt) }}</div>
                    <span v-if="o.orderType && o.orderType !== 'NORMAL'" class="badge bg-warning text-dark x-small me-1">{{ o.orderType }}</span>
                    <span class="badge bg-light text-dark border x-small">{{ o.store.storeName }}</span>
                  </td>

                  <td style="max-width: 220px;">
                    <div class="fw-bold text-dark">{{ o.customer.name }}</div>
                    <div class="x-small text-muted"><i class="bi bi-telephone me-1"></i>{{ o.customer.phone }}</div>
                    <div class="x-small text-muted text-truncate" :title="o.customer.address.fullText">
                      <i class="bi bi-geo-alt text-danger me-1"></i>{{ o.customer.address.fullText }}
                    </div>
                  </td>

                  <td style="max-width: 230px;">
                    <div class="fw-bold text-success">&#8377;{{ Number(o.finalAmount || 0).toFixed(2) }}
                      <span class="badge bg-light text-dark border ms-1 x-small">{{ o.paymentMethod }}</span>
                    </div>
                    <div class="x-small text-dark mt-1">
                      <strong>{{ o.itemsCount }} item(s):</strong>
                      <span v-for="(it, idx) in o.items.slice(0, 2)" :key="it.orderItemId">
                        {{ it.productName }} ({{ it.qty }} {{ it.unit }}){{ idx < Math.min(o.items.length, 2) - 1 ? ', ' : '' }}
                      </span>
                      <span v-if="o.items.length > 2" class="text-muted">+{{ o.items.length - 2 }}</span>
                    </div>
                  </td>

                  <td>
                    <div><span class="badge" :class="statusBadge(o.status)">{{ o.status }}</span></div>
                    <div v-if="o.dispatchBinId" class="mt-1">
                      <span class="badge bg-info text-dark x-small"><i class="bi bi-box me-1"></i>{{ o.dispatchBinId }}</span>
                    </div>
                    <div v-if="o.deliveryCode" class="x-small text-muted mt-1">OTP: <strong>{{ o.deliveryCode }}</strong></div>
                  </td>

                  <td>
                    <div v-if="o.picker.assigned">
                      <div class="fw-bold text-dark"><i class="bi bi-person-badge text-info me-1"></i>{{ o.picker.name }}</div>
                      <div class="x-small text-muted">{{ o.picker.mobile || '' }}</div>
                      <span class="badge bg-info-subtle text-info border border-info x-small">Pick: {{ o.picker.pickStatus }}</span>
                    </div>
                    <div v-else>
                      <span class="badge bg-warning-subtle text-warning border border-warning">Unassigned Picker</span>
                    </div>
                  </td>

                  <!-- 6 Picker Options -->
                  <td class="text-end pe-3" style="min-width: 310px;">
                    <div class="btn-group btn-group-sm flex-wrap justify-content-end gap-1">
                      <button class="btn btn-outline-primary btn-xs" @click="openPickerModal(o, 'assign')" :disabled="busy" title="1) Assign Picker">
                        1. Assign
                      </button>
                      <button class="btn btn-outline-info btn-xs text-dark" @click="runPickerAction(o, 'picking')" :disabled="busy || o.status === 'CANCELLED'" title="2) Set Picking">
                        2. Picking
                      </button>
                      <button class="btn btn-outline-secondary btn-xs" @click="runPickerAction(o, 'packing')" :disabled="busy || o.status === 'CANCELLED'" title="3) Set Packing">
                        3. Packing
                      </button>
                      <button class="btn btn-outline-success btn-xs" @click="openBinPlacedModal(o)" :disabled="busy || o.status === 'CANCELLED'" title="4) Bin Placed">
                        4. Bin Placed
                      </button>
                      <button class="btn btn-outline-danger btn-xs" @click="runPickerAction(o, 'cancel')" :disabled="busy || o.status === 'CANCELLED' || o.status === 'DELIVERED'" title="5) Cancel Order">
                        5. Cancel
                      </button>
                      <button class="btn btn-warning btn-xs text-dark fw-bold" @click="openPickerModal(o, 'transfer')" :disabled="busy || o.status === 'CANCELLED'" title="6) Transfer to Other Picker">
                        6. Transfer
                      </button>
                    </div>
                    <div class="mt-1">
                      <button class="btn btn-link btn-xs text-decoration-none p-0" @click="openOrderDetail(o)">
                        <i class="bi bi-eye me-1"></i>View Items &amp; Timeline
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>

      <!-- MODAL: ASSIGN / TRANSFER PICKER -->
      <div class="modal fade" tabindex="-1" ref="pickerModal">
        <div class="modal-dialog">
          <div class="modal-content" v-if="modalOrder">
            <div class="modal-header bg-primary text-white">
              <h5 class="modal-title fw-bold">
                {{ pickerModalMode === 'transfer' ? 'Transfer to Other Picker' : 'Assign Picker' }} &bull; {{ modalOrder.orderNo }}
              </h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body small">
              <div v-if="pickerModalMode === 'assign'" class="mb-3">
                <label class="form-label fw-bold">Assignment Mode</label>
                <div class="btn-group w-100">
                  <button type="button" class="btn fw-bold" :class="pickerForm.mode === 'AUTO' ? 'btn-success' : 'btn-outline-success'" @click="pickerForm.mode = 'AUTO'">
                    Auto Assign Best Free Picker
                  </button>
                  <button type="button" class="btn fw-bold" :class="pickerForm.mode === 'MANUAL' ? 'btn-primary' : 'btn-outline-primary'" @click="pickerForm.mode = 'MANUAL'">
                    Select Picker Manually
                  </button>
                </div>
              </div>

              <div v-if="pickerModalMode === 'transfer' || pickerForm.mode === 'MANUAL'" class="mb-3">
                <label class="form-label fw-bold">Select Picker</label>
                <select v-model="pickerForm.pickerUserId" class="form-select form-select-sm">
                  <option :value="null">-- Choose Picker --</option>
                  <option v-for="p in pickers" :key="p.userId" :value="p.userId" :disabled="pickerModalMode === 'transfer' && p.userId === modalOrder.picker?.userId">
                    {{ p.name }} ({{ p.role }}) {{ p.isOnline ? '[Online]' : '[Offline]' }} &bull; Active: {{ p.activePicksCount }}
                  </option>
                </select>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>
              <button type="button" class="btn btn-primary btn-sm fw-bold" @click="submitPickerModal" :disabled="busy">
                {{ pickerModalMode === 'transfer' ? 'Transfer Picker' : 'Assign Picker' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL: BIN PLACED -->
      <div class="modal fade" tabindex="-1" ref="binModal">
        <div class="modal-dialog modal-sm">
          <div class="modal-content" v-if="modalOrder">
            <div class="modal-header bg-success text-white">
              <h6 class="modal-title fw-bold">4) Bin Placed &bull; {{ modalOrder.orderNo }}</h6>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body small">
              <label class="form-label fw-bold">Dispatch Bin ID</label>
              <input v-model="binForm.dispatchBinId" class="form-control form-control-sm text-uppercase font-monospace" placeholder="DISPATCH-BIN-01">
              <div class="x-small text-muted mt-1">Marks order BIN_PLACED &amp; auto-assigns a free Rider if available.</div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
              <button type="button" class="btn btn-success btn-sm fw-bold" @click="submitBinPlaced" :disabled="busy">Confirm Bin Placed</button>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL: FULL ORDER DETAIL -->
      <div class="modal fade" tabindex="-1" ref="detailModal">
        <div class="modal-dialog modal-lg modal-dialog-scrollable">
          <div class="modal-content" v-if="selectedOrder">
            <div class="modal-header bg-dark text-white">
              <h5 class="modal-title fw-bold mb-0">{{ selectedOrder.orderNo }} &bull; {{ selectedOrder.status }}</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body small">
              <div class="mb-2"><strong>Customer:</strong> {{ selectedOrder.customer.name }} ({{ selectedOrder.customer.phone }})</div>
              <div class="mb-3"><strong>Address:</strong> {{ selectedOrder.customer.address.fullText }}</div>
              <table class="table table-sm table-bordered mb-3">
                <thead class="table-light">
                  <tr><th>Item</th><th>UOM</th><th class="text-center">Qty</th><th class="text-end">Price</th></tr>
                </thead>
                <tbody>
                  <tr v-for="it in selectedOrder.items" :key="it.orderItemId">
                    <td>{{ it.productName }}</td>
                    <td>{{ it.unit }}</td>
                    <td class="text-center">{{ it.qty }}</td>
                    <td class="text-end">&#8377;{{ it.price.toFixed(2) }}</td>
                  </tr>
                </tbody>
              </table>
              <h6 class="fw-bold">Timeline</h6>
              <div v-for="h in selectedOrder.statusHistory" :key="h.historyId" class="border-bottom py-1 d-flex justify-content-between">
                <span><span class="badge bg-secondary me-1">{{ h.status }}</span> {{ h.comment }}</span>
                <span class="text-muted">{{ formatDate(h.timestamp) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL: QUICK ADD PICKER -->
      <div class="modal fade" tabindex="-1" ref="quickStaffModal">
        <div class="modal-dialog">
          <div class="modal-content">
            <div class="modal-header bg-primary text-white">
              <h5 class="modal-title fw-bold">Add Active Picker</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body small">
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <label class="form-label fw-bold">First Name *</label>
                  <input v-model="staffForm.firstName" class="form-control form-control-sm">
                </div>
                <div class="col-6">
                  <label class="form-label fw-bold">Last Name</label>
                  <input v-model="staffForm.lastName" class="form-control form-control-sm">
                </div>
              </div>
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <label class="form-label fw-bold">Mobile *</label>
                  <input v-model="staffForm.mobile" class="form-control form-control-sm">
                </div>
                <div class="col-6">
                  <label class="form-label fw-bold">Store</label>
                  <select v-model="staffForm.storeId" class="form-select form-select-sm">
                    <option v-for="s in stores" :key="s.storeId" :value="s.storeId">{{ s.storeName }}</option>
                  </select>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
              <button type="button" class="btn btn-primary btn-sm fw-bold" @click="saveQuickStaff" :disabled="busy">Save Picker</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,

  data() {
    return {
      loading: true,
      busy: false,
      alertMsg: '',
      alertType: 'success',
      orders: [],
      pickers: [],
      stores: [],
      summary: { total: 0, placed: 0, picking: 0, unassignedPicker: 0, delivered: 0, cancelled: 0 },
      search: '',
      filterStatus: 'ALL',
      filterAssignment: 'ALL',
      filterStore: 'ALL',
      selectedOrder: null,
      modalOrder: null,
      pickerModalMode: 'assign',
      pickerForm: { mode: 'MANUAL', pickerUserId: null },
      binForm: { dispatchBinId: 'DISPATCH-BIN-01' },
      staffForm: { role: 'picker', firstName: '', lastName: '', mobile: '', storeId: 1 },
      pickerModalInstance: null,
      binModalInstance: null,
      detailModalInstance: null,
      quickStaffModalInstance: null
    };
  },

  computed: {
    canManagePickers() {
      const r = String(this.$root?.currentUser?.Role || '').toLowerCase();
      return ['superadmin', 'admin', 'manager', 'incharger', 'incharge'].includes(r);
    },
    canAccessRiders() {
      const r = String(this.$root?.currentUser?.Role || '').toLowerCase();
      return ['superadmin', 'admin', 'fleet-manager', 'fleet-coach', 'feltmanager'].includes(r);
    }
  },

  mounted() {
    if (this.$refs.pickerModal) this.pickerModalInstance = new bootstrap.Modal(this.$refs.pickerModal);
    if (this.$refs.binModal) this.binModalInstance = new bootstrap.Modal(this.$refs.binModal);
    if (this.$refs.detailModal) this.detailModalInstance = new bootstrap.Modal(this.$refs.detailModal);
    if (this.$refs.quickStaffModal) this.quickStaffModalInstance = new bootstrap.Modal(this.$refs.quickStaffModal);
    if (this.canManagePickers) {
      this.fetchStaffOptions();
      this.fetchOrders();
    }
  },

  methods: {
    authHeaders() {
      return { Authorization: `Bearer ${localStorage.getItem('token')}` };
    },
    notify(msg, type = 'success') {
      this.alertMsg = msg;
      this.alertType = type;
    },
    async fetchStaffOptions() {
      try {
        const res = await axios.get('/api/admin/sales/staff-options', { headers: this.authHeaders() });
        if (res.data.success) {
          this.pickers = res.data.pickers || [];
          this.stores = res.data.stores || [];
        }
      } catch (e) {}
    },
    async fetchOrders() {
      this.loading = true;
      try {
        const res = await axios.get('/api/admin/sales/orders', {
          headers: this.authHeaders(),
          params: {
            status: this.filterStatus,
            assignmentMode: this.filterAssignment,
            storeId: this.filterStore,
            search: this.search
          }
        });
        if (res.data.success) {
          this.orders = res.data.orders || [];
          this.summary = res.data.summary || this.summary;
        }
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.loading = false;
      }
    },
    async autoAssignAll() {
      this.busy = true;
      try {
        const res = await axios.post('/api/admin/sales/orders/auto-assign-all', {}, { headers: this.authHeaders() });
        this.notify(res.data.message);
        await Promise.all([this.fetchOrders(), this.fetchStaffOptions()]);
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },
    openPickerModal(order, mode) {
      this.modalOrder = order;
      this.pickerModalMode = mode;
      this.pickerForm = {
        mode: mode === 'transfer' ? 'MANUAL' : 'MANUAL',
        pickerUserId: mode === 'transfer' ? null : (order.picker?.userId || null)
      };
      if (this.pickerModalInstance) this.pickerModalInstance.show();
    },
    async submitPickerModal() {
      if (!this.modalOrder) return;
      this.busy = true;
      try {
        const res = await axios.post(
          `/api/admin/sales/orders/${this.modalOrder.orderId}/picker-action`,
          {
            action: this.pickerModalMode,
            mode: this.pickerForm.mode,
            pickerUserId: this.pickerForm.pickerUserId
          },
          { headers: this.authHeaders() }
        );
        this.notify(res.data.message);
        if (this.pickerModalInstance) this.pickerModalInstance.hide();
        await Promise.all([this.fetchOrders(), this.fetchStaffOptions()]);
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },
    openBinPlacedModal(order) {
      this.modalOrder = order;
      this.binForm.dispatchBinId = order.dispatchBinId || `DISPATCH-BIN-0${(order.orderId % 5) + 1}`;
      if (this.binModalInstance) this.binModalInstance.show();
    },
    async submitBinPlaced() {
      if (!this.modalOrder) return;
      await this.runPickerAction(this.modalOrder, 'bin_placed', { dispatchBinId: this.binForm.dispatchBinId });
      if (this.binModalInstance) this.binModalInstance.hide();
    },
    async runPickerAction(order, action, extra = {}) {
      if (action === 'cancel' && !confirm(`Cancel Order ${order.orderNo}?`)) return;
      this.busy = true;
      try {
        const res = await axios.post(
          `/api/admin/sales/orders/${order.orderId}/picker-action`,
          { action, ...extra },
          { headers: this.authHeaders() }
        );
        this.notify(res.data.message);
        await Promise.all([this.fetchOrders(), this.fetchStaffOptions()]);
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },
    openOrderDetail(order) {
      this.selectedOrder = order;
      if (this.detailModalInstance) this.detailModalInstance.show();
    },
    openQuickStaffModal() {
      this.staffForm = { role: 'picker', firstName: '', lastName: '', mobile: '', storeId: this.stores[0]?.storeId || 1 };
      if (this.quickStaffModalInstance) this.quickStaffModalInstance.show();
    },
    async saveQuickStaff() {
      if (!this.staffForm.firstName || !this.staffForm.mobile) {
        this.notify('First name and mobile are required.', 'error');
        return;
      }
      this.busy = true;
      try {
        const res = await axios.post('/api/admin/sales/staff/quick-add', this.staffForm, { headers: this.authHeaders() });
        this.pickers = res.data.pickers || this.pickers;
        this.notify(res.data.message);
        if (this.quickStaffModalInstance) this.quickStaffModalInstance.hide();
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },
    formatDate(d) {
      if (!d) return '—';
      const dt = new Date(d);
      return isNaN(dt.getTime()) ? '—' : dt.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    },
    statusBadge(s) {
      const map = {
        PLACED: 'bg-primary',
        PICKING: 'bg-info text-dark',
        PACKING: 'bg-secondary',
        BIN_PLACED: 'bg-warning text-dark',
        READY_FOR_PICKUP: 'bg-warning text-dark',
        ASSIGNED: 'bg-primary',
        PICKED_UP: 'bg-info text-dark',
        OUT_FOR_DELIVERY: 'bg-warning text-dark',
        ARRIVED_AT_CUSTOMER: 'bg-warning text-dark',
        DELIVERED: 'bg-success',
        CANCELLED: 'bg-danger'
      };
      return map[s] || 'bg-dark';
    }
  }
};
