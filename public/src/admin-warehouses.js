// Admin Warehouses Component
const AdminWarehouses = {
  template: `
    <div class="container my-5">
      <div class="row">
        <div class="col-12">
          <div class="card">
            <div class="card-header bg-primary text-white d-flex justify-content-between align-items-center">
              <h4 class="mb-0"><i class="bi bi-building"></i> {{ ($root.isManager || $root.isIncharge) ? 'Warehouse Monitor' : 'Manage Warehouses' }}</h4>
              <div>
                <button v-if="!$root.isManager && !$root.isIncharge" class="btn btn-success btn-sm me-2" @click="openCreateModal"><i class="bi bi-plus-circle"></i> Add Warehouse</button>
                
                <!-- Status Cycle Button (Beside Back) -->
                <button v-if="warehouses.length > 0 && ($root.isManager || $root.isAdmin || $root.isSuperadmin || ($root.currentUser && ['accountmanager', 'cluster'].includes($root.currentUser.Role)))" 
                  class="btn btn-sm me-2 shadow-sm border text-white btn-success" 
                  @click="cycleGlobalStatus"
                  :disabled="cycling">
                  <i class="bi bi-arrow-repeat me-1"></i>
                  {{ warehouses[0].Status || 'Active' }}
                </button>

                <router-link to="/admin" class="btn btn-light btn-sm"><i class="bi bi-arrow-left"></i> Back</router-link>
              </div>
            </div>
            <div class="card-body">
              <div v-if="loading" class="text-center"><div class="spinner-border"></div></div>
              <div v-else-if="error" class="alert alert-danger">{{ error }}</div>
              <div v-else-if="warehouses.length === 0" class="alert alert-info">
                No warehouses found. {{ $root.isManager ? '' : 'Click "Add Warehouse" to create one.' }}
              </div>
              <div v-else class="table-responsive">
                <table class="table table-striped table-hover">
                  <thead class="table-dark">
                    <tr>
                      <th>ID</th>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Contact</th>
                      <th>Status (Quick Toggle)</th>
                      <th>Coverage Radius</th>
                      <th>Address</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="w in warehouses" :key="w.WarehouseID" @click="goToStores(w.WarehouseID)" style="cursor: pointer;">
                      <td>{{ w.WarehouseID }}</td>
                      <td><strong>{{ w.Name }}</strong></td>
                      <td><span class="badge bg-secondary">{{ w.Type || 'Standard' }}</span></td>
                      <td>{{ w.Contact || 'N/A' }}</td>
                      <td>
                        <span class="badge" :class="w.Status === 'Active' ? 'bg-success' : (w.Status === 'Maintenance' ? 'bg-info' : 'bg-warning text-dark')">
                          {{ w.Status || 'Active' }}
                        </span>
                      </td>
                      <td @click.stop>
                        <div class="d-flex align-items-center gap-2">
                          <span class="badge bg-primary-subtle text-primary border border-primary-subtle">
                            <i class="bi bi-geo-alt-fill me-1"></i>{{ formatRadius(w.RadiusKm) }} km
                          </span>
                          <button
                            v-if="!$root.isManager && !$root.isIncharge"
                            type="button"
                            class="btn btn-outline-primary btn-sm py-0 px-2"
                            @click.stop="openRadiusModal(w)"
                            title="Edit Coverage Radius">
                            <i class="bi bi-pencil-square me-1"></i>Edit
                          </button>
                        </div>
                      </td>
                      <td>{{ cutText(w.Address, 30) }}</td>
                      <td>
                        <div class="btn-group btn-group-sm">
                          <button class="btn btn-info" @click.stop="editWarehouse(w)" :title="($root.isManager || $root.isIncharge) ? 'Edit Status' : 'Edit'"><i class="bi bi-pencil"></i></button>
                          <button v-if="!$root.isManager && !$root.isIncharge" class="btn btn-danger" @click.stop="deleteWarehouse(w.WarehouseID)" title="Delete"><i class="bi bi-trash"></i></button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Create/Edit Modal -->
      <div class="modal fade" id="warehouseModal" tabindex="-1" ref="warehouseModal">
        <div class="modal-dialog modal-lg">
          <div class="modal-content">
            <div class="modal-header bg-primary text-white">
              <h5 class="modal-title"><i class="bi" :class="isEditing ? 'bi-pencil-square' : 'bi-plus-circle'"></i> {{ isEditing ? (($root.isManager || $root.isIncharge) ? 'Edit Status' : 'Edit Warehouse') : 'Add Warehouse' }}</h5>
              <button type="button" class="btn-close btn-close-white" @click="closeModal"></button>
            </div>
            <div class="modal-body">
              <div v-if="modalError" class="alert alert-danger">{{ modalError }}</div>
              <form @submit.prevent="saveWarehouse">
                <div class="row">
                  <div class="col-md-6 mb-3">
                    <label class="form-label">Warehouse Name *</label>
                    <input type="text" class="form-control" v-model="formData.Name" :disabled="$root.isManager || $root.isIncharge" required>
                  </div>
                  <div class="col-md-6 mb-3">
                    <label class="form-label">Contact Number</label>
                    <input type="text" class="form-control" v-model="formData.Contact" :disabled="$root.isManager || $root.isIncharge">
                  </div>
                </div>
                <div class="row">
                  <div class="col-md-6 mb-3">
                    <label class="form-label">Type</label>
                    <select class="form-select" v-model="formData.Type" :disabled="$root.isManager || $root.isIncharge">
                      <option value="Main">Main Hub</option>
                      <option value="Standard">Standard</option>
                      <option value="Cold">Cold Storage</option>
                    </select>
                  </div>
                  <div class="col-md-6 mb-3">
                    <label class="form-label">Status</label>
                    <select class="form-select" v-model="formData.Status">
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                      <option value="Maintenance">Maintenance</option>
                    </select>
                  </div>
                </div>
                <div class="mb-3">
                  <label class="form-label">Full Address</label>
                  <textarea class="form-control" v-model="formData.Address" rows="2" :disabled="$root.isManager || $root.isIncharge"></textarea>
                </div>
                <div class="row">
                  <div class="col-md-4 mb-3">
                    <label class="form-label">Latitude</label>
                    <input type="number" step="any" class="form-control" v-model="formData.Lat" :disabled="$root.isManager || $root.isIncharge">
                  </div>
                  <div class="col-md-4 mb-3">
                    <label class="form-label">Longitude</label>
                    <input type="number" step="any" class="form-control" v-model="formData.Long" :disabled="$root.isManager || $root.isIncharge">
                  </div>
                  <div class="col-md-4 mb-3">
                    <label class="form-label">Coverage Radius (km)</label>
                    <div class="input-group">
                      <button type="button" class="btn btn-outline-secondary" @click="stepFormRadius(-0.5)" :disabled="$root.isManager || $root.isIncharge" title="Decrease by 0.5 km">-</button>
                      <input type="number" step="0.1" min="0.1" max="500" class="form-control text-center" v-model.number="formData.RadiusKm" :disabled="$root.isManager || $root.isIncharge">
                      <button type="button" class="btn btn-outline-secondary" @click="stepFormRadius(0.5)" :disabled="$root.isManager || $root.isIncharge" title="Increase by 0.5 km">+</button>
                    </div>
                    <small class="text-muted">Default: 3.1 km</small>
                  </div>
                </div>
                <div class="text-end mt-3">
                  <button type="button" class="btn btn-secondary me-2" @click="closeModal">Cancel</button>
                  <button type="submit" class="btn btn-primary" :disabled="saving">
                    <span v-if="saving" class="spinner-border spinner-border-sm"></span>
                    {{ saving ? 'Saving...' : 'Save Changes' }}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>

      <!-- Quick Edit Coverage Radius Modal -->
      <div class="modal fade" id="radiusModal" tabindex="-1" ref="radiusModal">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header bg-primary text-white">
              <h5 class="modal-title"><i class="bi bi-geo-alt-fill me-2"></i>Edit Coverage Radius</h5>
              <button type="button" class="btn-close btn-close-white" @click="closeRadiusModal"></button>
            </div>
            <div class="modal-body">
              <div v-if="radiusError" class="alert alert-danger">{{ radiusError }}</div>
              <div class="mb-3">
                <div class="fw-bold">{{ radiusForm.Name }} <span class="text-muted small">(WH #{{ radiusForm.WarehouseID }})</span></div>
                <div class="small text-muted">Coordinates: {{ radiusForm.Lat || 'N/A' }}, {{ radiusForm.Long || 'N/A' }}</div>
              </div>
              <form @submit.prevent="saveRadius">
                <label class="form-label fw-semibold">Delivery Coverage Radius (km)</label>
                <div class="input-group input-group-lg mb-2">
                  <button type="button" class="btn btn-outline-danger" @click="stepRadiusModal(-0.5)" title="Decrease 0.5 km">
                    <i class="bi bi-dash-lg"></i> 0.5
                  </button>
                  <input type="number" step="0.1" min="0.1" max="500" class="form-control text-center fw-bold" v-model.number="radiusForm.RadiusKm" required>
                  <span class="input-group-text">km</span>
                  <button type="button" class="btn btn-outline-success" @click="stepRadiusModal(0.5)" title="Increase 0.5 km">
                    <i class="bi bi-plus-lg"></i> 0.5
                  </button>
                </div>
                <div class="d-flex flex-wrap gap-2 mb-3">
                  <button type="button" class="btn btn-sm btn-outline-secondary" @click="radiusForm.RadiusKm = 1.5">1.5 km</button>
                  <button type="button" class="btn btn-sm btn-outline-primary" @click="radiusForm.RadiusKm = 3.1">3.1 km (Default)</button>
                  <button type="button" class="btn btn-sm btn-outline-secondary" @click="radiusForm.RadiusKm = 5">5 km</button>
                  <button type="button" class="btn btn-sm btn-outline-secondary" @click="radiusForm.RadiusKm = 10">10 km</button>
                  <button type="button" class="btn btn-sm btn-outline-secondary" @click="radiusForm.RadiusKm = 25">25 km</button>
                </div>
                <div class="small text-muted mb-3">
                  Customers within <strong>{{ formatRadius(radiusForm.RadiusKm) }} km</strong> of this warehouse can order in AlifShop.
                </div>
                <div class="text-end">
                  <button type="button" class="btn btn-secondary me-2" @click="closeRadiusModal">Cancel</button>
                  <button type="submit" class="btn btn-primary" :disabled="savingRadius">
                    <span v-if="savingRadius" class="spinner-border spinner-border-sm"></span>
                    {{ savingRadius ? 'Updating...' : 'Update Radius' }}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  data() {
    return {
      warehouses: [],
      loading: true,
      error: null,
      modalInstance: null,
      radiusModalInstance: null,
      isEditing: false,
      saving: false,
      savingRadius: false,
      cycling: false,
      modalError: null,
      radiusError: null,
      formData: this.getEmptyForm(),
      radiusForm: { WarehouseID: null, Name: '', Lat: null, Long: null, RadiusKm: 3.1 }
    };
  },
  mounted() {
    // Restrict access to admin and superadmin only
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    if (user.Role !== 'admin' && user.Role !== 'superadmin') {
      this.$router.push('/admin');
      return;
    }
    this.fetchWarehouses();
    this.modalInstance = new bootstrap.Modal(this.$refs.warehouseModal, { backdrop: 'static' });
    this.radiusModalInstance = new bootstrap.Modal(this.$refs.radiusModal, { backdrop: 'static' });
  },
  methods: {
    formatRadius(val) {
      const n = Number(val);
      return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : 3.1;
    },
    clampRadius(val) {
      const n = Number(val);
      const safe = Number.isFinite(n) && n > 0 ? n : 3.1;
      return Number(Math.min(500, Math.max(0.1, safe)).toFixed(1));
    },
    stepFormRadius(delta) {
      this.formData.RadiusKm = this.clampRadius((Number(this.formData.RadiusKm) || 3.1) + delta);
    },
    stepRadiusModal(delta) {
      this.radiusForm.RadiusKm = this.clampRadius((Number(this.radiusForm.RadiusKm) || 3.1) + delta);
    },
    async quickToggle(warehouse, newStatus) {
      const oldStatus = warehouse.Status;
      const token = localStorage.getItem('token');
      const mutation = `mutation UpdateWarehouse($WarehouseID: Int!, $Status: String) { 
        updateWarehouse(WarehouseID: $WarehouseID, Status: $Status) { WarehouseID Status } 
      }`;
      
      try {
        warehouse.Status = newStatus; // Optimistic update
        await graphqlRequest(mutation, { WarehouseID: warehouse.WarehouseID, Status: newStatus }, token);
      } catch (err) {
        warehouse.Status = oldStatus; // Rollback
        alert('Failed to update status: ' + err.message);
      }
    },
    async cycleGlobalStatus() {
      if (this.warehouses.length === 0) return;
      this.cycling = true;
      const warehouse = this.warehouses[0];
      const statuses = ['Active', 'Maintenance', 'Closed'];
      let nextIndex = (statuses.indexOf(warehouse.Status || 'Active') + 1) % statuses.length;
      const newStatus = statuses[nextIndex];
      
      try {
        await this.quickToggle(warehouse, newStatus);
      } finally {
        this.cycling = false;
      }
    },
    goToStores(WarehouseID) {
      this.$router.push({ path: '/admin/stores', query: { warehouseID: WarehouseID } });
    },
    getEmptyForm() {
      return { WarehouseID: null, Name: '', Contact: '', Type: 'Standard', Status: 'Active', Address: '', Lat: '', Long: '', RadiusKm: 3.1 };
    },
    cutText(text, length) {
      if (!text) return 'N/A';
      return text.length > length ? text.substring(0, length) + '...' : text;
    },
    async fetchWarehouses() {
      this.loading = true;
      const token = localStorage.getItem('token');
      if (!token) return this.$router.push('/login');

      const query = `query { allWarehouses { WarehouseID Name Type Contact Status Address Lat Long RadiusKm CreatedAt } }`;
      
      try {
        const data = await graphqlRequest(query, {}, token);
        this.warehouses = (data.allWarehouses || []).map(w => ({
          ...w,
          RadiusKm: this.formatRadius(w.RadiusKm)
        }));
      } catch (err) {
        this.error = err.message;
        if (err.message.includes('authorized')) this.$router.push('/');
      } finally {
        this.loading = false;
      }
    },
    openCreateModal() {
      this.isEditing = false;
      this.formData = this.getEmptyForm();
      this.modalError = null;
      this.modalInstance.show();
    },
    editWarehouse(warehouse) {
      this.isEditing = true;
      this.formData = { ...warehouse, RadiusKm: this.formatRadius(warehouse.RadiusKm) };
      this.modalError = null;
      this.modalInstance.show();
    },
    closeModal() {
      this.modalInstance.hide();
    },
    openRadiusModal(warehouse) {
      this.radiusError = null;
      this.radiusForm = {
        WarehouseID: warehouse.WarehouseID,
        Name: warehouse.Name || `Warehouse #${warehouse.WarehouseID}`,
        Lat: warehouse.Lat,
        Long: warehouse.Long,
        RadiusKm: this.formatRadius(warehouse.RadiusKm)
      };
      this.radiusModalInstance.show();
    },
    closeRadiusModal() {
      this.radiusModalInstance.hide();
    },
    async saveRadius() {
      this.savingRadius = true;
      this.radiusError = null;
      const token = localStorage.getItem('token');
      const radiusVal = Number(this.radiusForm.RadiusKm);
      if (!Number.isFinite(radiusVal) || radiusVal <= 0) {
        this.radiusError = 'Please enter a valid positive radius in km.';
        this.savingRadius = false;
        return;
      }
      try {
        const mutation = `mutation UpdateWarehouseRadius($WarehouseID: Int!, $RadiusKm: Float) {
          updateWarehouse(WarehouseID: $WarehouseID, RadiusKm: $RadiusKm) { WarehouseID RadiusKm }
        }`;
        const data = await graphqlRequest(mutation, {
          WarehouseID: this.radiusForm.WarehouseID,
          RadiusKm: Number(radiusVal.toFixed(2))
        }, token);
        const updatedRadius = this.formatRadius(data?.updateWarehouse?.RadiusKm ?? radiusVal);
        const target = this.warehouses.find(w => w.WarehouseID === this.radiusForm.WarehouseID);
        if (target) target.RadiusKm = updatedRadius;
        this.closeRadiusModal();
      } catch (err) {
        this.radiusError = err.message;
      } finally {
        this.savingRadius = false;
      }
    },
    async saveWarehouse() {
      this.saving = true;
      this.modalError = null;
      const token = localStorage.getItem('token');
      
      try {
        let mutation, vars;
        
        // Parse floats if provided
        const Lat = this.formData.Lat !== '' && this.formData.Lat !== null ? parseFloat(this.formData.Lat) : null;
        const Long = this.formData.Long !== '' && this.formData.Long !== null ? parseFloat(this.formData.Long) : null;
        const RadiusKm = this.formatRadius(this.formData.RadiusKm);

        if (this.isEditing) {
          mutation = `mutation UpdateWarehouse($WarehouseID: Int!, $Name: String, $Address: String, $Lat: Float, $Long: Float, $Contact: String, $Type: String, $Status: String, $RadiusKm: Float) { 
            updateWarehouse(WarehouseID: $WarehouseID, Name: $Name, Address: $Address, Lat: $Lat, Long: $Long, Contact: $Contact, Type: $Type, Status: $Status, RadiusKm: $RadiusKm) { WarehouseID RadiusKm } 
          }`;
          vars = { ...this.formData, Lat, Long, RadiusKm };
        } else {
          mutation = `mutation CreateWarehouse($Name: String, $Address: String, $Lat: Float, $Long: Float, $Contact: String, $Type: String, $Status: String, $RadiusKm: Float) { 
            createWarehouse(Name: $Name, Address: $Address, Lat: $Lat, Long: $Long, Contact: $Contact, Type: $Type, Status: $Status, RadiusKm: $RadiusKm) { WarehouseID RadiusKm } 
          }`;
          vars = { 
            Name: this.formData.Name, Address: this.formData.Address,
            Lat, Long, Contact: this.formData.Contact, 
            Type: this.formData.Type, Status: this.formData.Status,
            RadiusKm
          };
        }

        await graphqlRequest(mutation, vars, token);
        this.closeModal();
        this.fetchWarehouses();
      } catch (err) {
        this.modalError = err.message;
      } finally {
        this.saving = false;
      }
    },
    async deleteWarehouse(WarehouseID) {
      if (!confirm('Are you sure you want to delete this warehouse?')) return;
      const token = localStorage.getItem('token');
      const mutation = `mutation DeleteWarehouse($WarehouseID: Int!) { deleteWarehouse(WarehouseID: $WarehouseID) }`;
      
      try {
        await graphqlRequest(mutation, { WarehouseID }, token);
        this.fetchWarehouses();
      } catch (err) {
        alert(err.message);
      }
    }
  }
};

// Export for ES modules (if needed)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = AdminWarehouses;
}
