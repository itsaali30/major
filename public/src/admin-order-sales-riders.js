// Admin Sales Riders Dispatch Component (/admin/order/sales/riders)
// Roles: admin / fleet-manager / fleet-coach (feltmanager)
// Options: 1) Assign, 2) Forced-Mark-Arrived, 3) Forced-Delivered, 4) Cancel, 5) Transfer to Rider
const AdminOrderSalesRiders = {
  template: `
    <div class="container-fluid my-4">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3">
        <div>
          <nav aria-label="breadcrumb">
            <ol class="breadcrumb mb-1 small">
              <li class="breadcrumb-item"><router-link to="/admin">Dashboard</router-link></li>
              <li class="breadcrumb-item"><router-link to="/admin/order/sales">Sales Orders</router-link></li>
              <li class="breadcrumb-item active">Riders Fleet Dispatch</li>
            </ol>
          </nav>
          <h3 class="fw-bold mb-0 text-dark">
            <i class="bi bi-bicycle text-primary me-2"></i> Sales Orders &mdash; Riders Fleet Control
          </h3>
          <p class="text-muted small mb-0">
            Admin / Fleet-Manager / Fleet-Coach &bull; Options: 1) Assign &bull; 2) Forced-Mark-Arrived &bull; 3) Forced-Delivered &bull; 4) Cancel &bull; 5) Transfer to Rider
          </p>
        </div>

        <div class="d-flex flex-wrap gap-2">
          <router-link v-if="canManagePickers" to="/admin/order/sales" class="btn btn-outline-success btn-sm fw-bold">
            <i class="bi bi-box-seam me-1"></i> Picker Orders
          </router-link>
          <router-link to="/admin/sales-return" class="btn btn-outline-danger btn-sm fw-bold">
            <i class="bi bi-arrow-return-left me-1"></i> Return Pickups
          </router-link>
          <button class="btn btn-outline-primary btn-sm fw-bold" @click="openQuickRiderModal">
            <i class="bi bi-person-plus me-1"></i> Add Rider
          </button>
          <button class="btn btn-dark btn-sm fw-bold" @click="fetchOrders" :disabled="loading">
            <i class="bi bi-arrow-clockwise me-1"></i> Refresh
          </button>
          <router-link to="/admin" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-arrow-left"></i>
          </router-link>
        </div>
      </div>

      <!-- Role Guard -->
      <div v-if="!canManageRiders" class="alert alert-danger shadow-sm">
        <i class="bi bi-shield-lock-fill me-2"></i>
        Access Denied. Only <strong>Admin</strong>, <strong>Fleet-Manager</strong>, or <strong>Fleet-Coach</strong> can access <code>/admin/order/sales/riders</code>.
      </div>

      <template v-else>
        <div v-if="alertMsg" class="alert alert-dismissible fade show shadow-sm" :class="alertType === 'error' ? 'alert-danger' : 'alert-success'">
          <i class="bi me-2" :class="alertType === 'error' ? 'bi-exclamation-triangle-fill' : 'bi-check-circle-fill'"></i>
          {{ alertMsg }}
          <button type="button" class="btn-close" @click="alertMsg = ''"></button>
        </div>

        <!-- Filters -->
        <div class="card border-0 shadow-sm mb-3">
          <div class="card-body p-2">
            <div class="row g-2 align-items-center">
              <div class="col-md-5">
                <div class="input-group input-group-sm">
                  <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
                  <input v-model="search" @keyup.enter="fetchOrders" class="form-control" placeholder="Search Order #, Customer, Phone, Rider, Bin ID...">
                </div>
              </div>
              <div class="col-md-4">
                <select v-model="filterStatus" @change="fetchOrders" class="form-select form-select-sm">
                  <option value="ALL">All Delivery Stages</option>
                  <option value="BIN_PLACED">BIN_PLACED (Ready for Rider)</option>
                  <option value="ASSIGNED">ASSIGNED</option>
                  <option value="ACCEPTED">ACCEPTED</option>
                  <option value="PICKED_UP">PICKED_UP</option>
                  <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY</option>
                  <option value="ARRIVED_AT_CUSTOMER">ARRIVED_AT_CUSTOMER</option>
                  <option value="DELIVERED">DELIVERED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
              <div class="col-md-3">
                <select v-model="filterAssignment" @change="fetchOrders" class="form-select form-select-sm">
                  <option value="ALL">All Rider Filters</option>
                  <option value="UNASSIGNED_RIDER">Unassigned Rider Only</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <!-- Riders Orders Table -->
        <div class="card border-0 shadow-sm overflow-hidden">
          <div class="card-header bg-dark text-white d-flex justify-content-between align-items-center py-2">
            <span class="fw-bold small"><i class="bi bi-bicycle me-2"></i> Rider Dispatch Queue ({{ orders.length }})</span>
            <span class="x-small text-white-50">Active Riders: {{ riders.length }}</span>
          </div>

          <div v-if="loading && orders.length === 0" class="text-center py-5">
            <div class="spinner-border text-primary"></div>
          </div>

          <div v-else-if="orders.length === 0" class="text-center py-5 text-muted">
            <i class="bi bi-bicycle fs-1 d-block mb-2"></i>
            <h6>No orders found</h6>
          </div>

          <div v-else class="table-responsive">
            <table class="table table-hover align-middle mb-0 small">
              <thead class="table-light">
                <tr>
                  <th class="ps-3">Order &amp; Bin</th>
                  <th>Customer &amp; Address</th>
                  <th>Status &amp; OTP</th>
                  <th>Assigned Rider</th>
                  <th class="text-end pe-3">Rider Options (1-5)</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="o in orders" :key="o.orderId">
                  <td class="ps-3">
                    <div class="fw-bold text-primary">{{ o.orderNo }}</div>
                    <div class="x-small text-muted">#{{ o.orderId }} &bull; &#8377;{{ Number(o.finalAmount || 0).toFixed(2) }} ({{ o.paymentMethod }})</div>
                    <span v-if="o.dispatchBinId" class="badge bg-info text-dark x-small mt-1"><i class="bi bi-box me-1"></i>{{ o.dispatchBinId }}</span>
                    <span v-if="o.orderType && o.orderType !== 'NORMAL'" class="badge bg-warning text-dark x-small ms-1">{{ o.orderType }}</span>
                  </td>

                  <td style="max-width: 240px;">
                    <div class="fw-bold text-dark">{{ o.customer.name }}</div>
                    <div class="x-small text-muted"><i class="bi bi-telephone me-1"></i>{{ o.customer.phone }}</div>
                    <div class="x-small text-muted text-truncate" :title="o.customer.address.fullText">
                      <i class="bi bi-geo-alt text-danger me-1"></i>{{ o.customer.address.fullText }}
                    </div>
                  </td>

                  <td>
                    <span class="badge" :class="statusBadge(o.status)">{{ o.status }}</span>
                    <div v-if="o.deliveryCode" class="x-small text-dark mt-1">Delivery OTP: <strong>{{ o.deliveryCode }}</strong></div>
                  </td>

                  <td>
                    <div v-if="o.rider.assigned">
                      <div class="fw-bold text-dark"><i class="bi bi-bicycle text-success me-1"></i>{{ o.rider.name }}</div>
                      <div class="x-small text-muted">{{ o.rider.mobile || '' }} &bull; {{ o.rider.vehicleType }}</div>
                      <span class="badge bg-success-subtle text-success border border-success x-small">{{ o.rider.deliveryStatus }}</span>
                    </div>
                    <div v-else>
                      <span class="badge bg-danger-subtle text-danger border border-danger">Unassigned Rider</span>
                    </div>
                  </td>

                  <td class="text-end pe-3" style="min-width: 340px;">
                    <div class="btn-group btn-group-sm flex-wrap justify-content-end gap-1">
                      <button class="btn btn-outline-primary btn-xs" @click="openRiderModal(o, 'assign')" :disabled="busy" title="1) Assign Rider">
                        1. Assign
                      </button>
                      <button class="btn btn-outline-warning btn-xs text-dark" @click="runRiderAction(o, 'forced_mark_arrived')" :disabled="busy || o.status === 'CANCELLED' || o.status === 'DELIVERED'" title="2) Forced Mark Arrived">
                        2. Forced-Mark-Arrived
                      </button>
                      <button class="btn btn-outline-success btn-xs" @click="runRiderAction(o, 'forced_delivered')" :disabled="busy || o.status === 'CANCELLED' || o.status === 'DELIVERED'" title="3) Forced Delivered">
                        3. Forced-Delivered
                      </button>
                      <button class="btn btn-outline-danger btn-xs" @click="runRiderAction(o, 'cancel')" :disabled="busy || o.status === 'CANCELLED' || o.status === 'DELIVERED'" title="4) Cancel">
                        4. Cancel
                      </button>
                      <button class="btn btn-warning btn-xs text-dark fw-bold" @click="openRiderModal(o, 'transfer')" :disabled="busy || o.status === 'CANCELLED' || o.status === 'DELIVERED'" title="5) Transfer to Rider">
                        5. Transfer to Rider
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>

      <!-- MODAL: ASSIGN / TRANSFER RIDER -->
      <div class="modal fade" tabindex="-1" ref="riderModal">
        <div class="modal-dialog">
          <div class="modal-content" v-if="modalOrder">
            <div class="modal-header bg-primary text-white">
              <h5 class="modal-title fw-bold">
                {{ riderModalMode === 'transfer' ? 'Transfer to Another Rider' : 'Assign Rider' }} &bull; {{ modalOrder.orderNo }}
              </h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body small">
              <div v-if="riderModalMode === 'assign'" class="mb-3">
                <label class="form-label fw-bold">Assignment Mode</label>
                <div class="btn-group w-100">
                  <button type="button" class="btn fw-bold" :class="riderForm.mode === 'AUTO' ? 'btn-success' : 'btn-outline-success'" @click="riderForm.mode = 'AUTO'">
                    Auto Assign Best Free Rider
                  </button>
                  <button type="button" class="btn fw-bold" :class="riderForm.mode === 'MANUAL' ? 'btn-primary' : 'btn-outline-primary'" @click="riderForm.mode = 'MANUAL'">
                    Select Rider Manually
                  </button>
                </div>
              </div>

              <div v-if="riderModalMode === 'transfer' || riderForm.mode === 'MANUAL'" class="mb-3">
                <label class="form-label fw-bold">Select Rider</label>
                <select v-model="riderForm.riderUserId" class="form-select form-select-sm">
                  <option :value="null">-- Choose Rider --</option>
                  <option v-for="r in riders" :key="r.userId" :value="r.userId" :disabled="riderModalMode === 'transfer' && r.userId === modalOrder.rider?.userId">
                    {{ r.name }} ({{ r.vehicleType }}) {{ r.isOnline ? '[Online]' : '[Offline]' }} &bull; Active Trips: {{ r.activeDeliveriesCount }}
                  </option>
                </select>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>
              <button type="button" class="btn btn-primary btn-sm fw-bold" @click="submitRiderModal" :disabled="busy">
                {{ riderModalMode === 'transfer' ? 'Transfer to Rider' : 'Assign Rider' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL: QUICK ADD RIDER -->
      <div class="modal fade" tabindex="-1" ref="quickRiderModal">
        <div class="modal-dialog">
          <div class="modal-content">
            <div class="modal-header bg-primary text-white">
              <h5 class="modal-title fw-bold">Add Active Delivery Rider</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body small">
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <label class="form-label fw-bold">First Name *</label>
                  <input v-model="riderCreateForm.firstName" class="form-control form-control-sm">
                </div>
                <div class="col-6">
                  <label class="form-label fw-bold">Last Name</label>
                  <input v-model="riderCreateForm.lastName" class="form-control form-control-sm">
                </div>
              </div>
              <div class="row g-2 mb-2">
                <div class="col-6">
                  <label class="form-label fw-bold">Mobile *</label>
                  <input v-model="riderCreateForm.mobile" class="form-control form-control-sm">
                </div>
                <div class="col-6">
                  <label class="form-label fw-bold">Vehicle Type</label>
                  <input v-model="riderCreateForm.vehicleType" class="form-control form-control-sm">
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Cancel</button>
              <button type="button" class="btn btn-primary btn-sm fw-bold" @click="saveQuickRider" :disabled="busy">Save Rider</button>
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
      riders: [],
      stores: [],
      search: '',
      filterStatus: 'ALL',
      filterAssignment: 'ALL',
      modalOrder: null,
      riderModalMode: 'assign',
      riderForm: { mode: 'MANUAL', riderUserId: null },
      riderCreateForm: { role: 'rider', firstName: '', lastName: '', mobile: '', vehicleType: 'EV Scooter', storeId: 1 },
      riderModalInstance: null,
      quickRiderModalInstance: null
    };
  },

  computed: {
    canManageRiders() {
      const r = String(this.$root?.currentUser?.Role || '').toLowerCase();
      return ['superadmin', 'admin', 'fleet-manager', 'fleet-coach', 'feltmanager'].includes(r);
    },
    canManagePickers() {
      const r = String(this.$root?.currentUser?.Role || '').toLowerCase();
      return ['superadmin', 'admin', 'manager', 'incharger', 'incharge'].includes(r);
    }
  },

  mounted() {
    if (this.$refs.riderModal) this.riderModalInstance = new bootstrap.Modal(this.$refs.riderModal);
    if (this.$refs.quickRiderModal) this.quickRiderModalInstance = new bootstrap.Modal(this.$refs.quickRiderModal);
    if (this.canManageRiders) {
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
          this.riders = res.data.riders || [];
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
            search: this.search
          }
        });
        if (res.data.success) {
          this.orders = res.data.orders || [];
        }
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.loading = false;
      }
    },
    openRiderModal(order, mode) {
      this.modalOrder = order;
      this.riderModalMode = mode;
      this.riderForm = {
        mode: 'MANUAL',
        riderUserId: mode === 'transfer' ? null : (order.rider?.userId || null)
      };
      if (this.riderModalInstance) this.riderModalInstance.show();
    },
    async submitRiderModal() {
      if (!this.modalOrder) return;
      this.busy = true;
      try {
        const res = await axios.post(
          `/api/admin/sales/orders/${this.modalOrder.orderId}/rider-action`,
          {
            action: this.riderModalMode,
            mode: this.riderForm.mode,
            riderUserId: this.riderForm.riderUserId
          },
          { headers: this.authHeaders() }
        );
        this.notify(res.data.message);
        if (this.riderModalInstance) this.riderModalInstance.hide();
        await Promise.all([this.fetchOrders(), this.fetchStaffOptions()]);
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },
    async runRiderAction(order, action) {
      if (action === 'cancel' && !confirm(`Cancel Order ${order.orderNo}?`)) return;
      this.busy = true;
      try {
        const res = await axios.post(
          `/api/admin/sales/orders/${order.orderId}/rider-action`,
          { action },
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
    openQuickRiderModal() {
      this.riderCreateForm = { role: 'rider', firstName: '', lastName: '', mobile: '', vehicleType: 'EV Scooter', storeId: this.stores[0]?.storeId || 1 };
      if (this.quickRiderModalInstance) this.quickRiderModalInstance.show();
    },
    async saveQuickRider() {
      if (!this.riderCreateForm.firstName || !this.riderCreateForm.mobile) {
        this.notify('First name and mobile are required.', 'error');
        return;
      }
      this.busy = true;
      try {
        const res = await axios.post('/api/admin/sales/staff/quick-add', this.riderCreateForm, { headers: this.authHeaders() });
        this.riders = res.data.riders || this.riders;
        this.notify(res.data.message);
        if (this.quickRiderModalInstance) this.quickRiderModalInstance.hide();
      } catch (err) {
        this.notify(err.response?.data?.message || err.message, 'error');
      } finally {
        this.busy = false;
      }
    },
    statusBadge(s) {
      const map = {
        BIN_PLACED: 'bg-warning text-dark',
        READY_FOR_PICKUP: 'bg-warning text-dark',
        ASSIGNED: 'bg-primary',
        ACCEPTED: 'bg-info text-dark',
        PICKED_UP: 'bg-info text-dark',
        OUT_FOR_DELIVERY: 'bg-warning text-dark',
        ARRIVED_AT_CUSTOMER: 'bg-warning text-dark',
        DELIVERED: 'bg-success',
        CANCELLED: 'bg-danger'
      };
      return map[s] || 'bg-secondary';
    }
  }
};
