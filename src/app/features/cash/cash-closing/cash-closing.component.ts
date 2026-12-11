import { Component, OnInit, OnDestroy, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { CierreCaja, GastoCaja, Turno } from '../../../core/interfaces/cierre-caja.model';
import { Pedido } from '../../../core/interfaces/pedido.model';
import { FirestoreService } from '../../../core/services/firestore.service';
import { AuthService } from '../../../core/services/auth.service';
import { AlertService } from '../../../core/services/alert.service';

@Component({
  selector: 'app-cash-closing',
  imports: [CommonModule, FormsModule],
  templateUrl: './cash-closing.component.html',
  styleUrl: './cash-closing.component.css'
})
export class CashClosingComponent implements OnInit, OnDestroy {
  private firestoreService = inject(FirestoreService);
  private authService = inject(AuthService);
  private alertService = inject(AlertService);

  private ventasSub: Subscription | null = null;
  private cierresSub: Subscription | null = null;

  // Wizard Stepper (1 a 5)
  currentStep: 1 | 2 | 3 | 4 | 5 = 1;
  isSaving = false;
  isClosed = false;
  fechaCaja: Date = new Date();

  currentUser = this.authService.currentUser;
  responsableNombre = computed(() => {
    const user = this.currentUser();
    if (!user) return 'Usuario';
    return `${user.nombre || ''} ${user.apellido || ''}`.trim() || user.email || 'Usuario';
  });

  // Paso 1: Turno
  turno: Turno = 'mañana';

  // Paso 2: Ventas del sistema según turno
  ventasEfectivo = 0;
  ventasTransferencia = 0;
  ventasDebito = 0;
  ventasCredito = 0;
  isLoadingVentas = false;

  // Paso 3: Montos reales por método de pago
  efectivoReal = 0;
  transferenciaReal = 0;
  debitoReal = 0;
  creditoReal = 0;

  // Paso 4: Gastos en efectivo y transferencia
  gastos: GastoCaja[] = [];
  gastoMetodo: 'efectivo' | 'transferencia' = 'efectivo';
  gastoMonto: number | null = null;
  gastoConcepto = '';

  // Paso 5: Efectivo dejado para el siguiente turno (solo registro) y observaciones
  efectivoDejado = 0;
  observaciones = '';

  // Historial de cierres
  cierresAnteriores: CierreCaja[] = [];

  ngOnInit(): void {
    this.cargarVentasDelTurno();
    this.cargarHistorialCierres();
  }

  ngOnDestroy(): void {
    this.ventasSub?.unsubscribe();
    this.cierresSub?.unsubscribe();
  }

  seleccionarTurno(turno: Turno): void {
    this.turno = turno;
    this.cargarVentasDelTurno();
  }

  siguientePaso(): void {
    if (this.currentStep < 5) {
      this.currentStep = (this.currentStep + 1) as 1 | 2 | 3 | 4 | 5;
    }
  }

  pasoAnterior(): void {
    if (this.currentStep > 1) {
      this.currentStep = (this.currentStep - 1) as 1 | 2 | 3 | 4 | 5;
    }
  }

  irAPaso(step: 1 | 2 | 3 | 4 | 5): void {
    this.currentStep = step;
  }

  cargarVentasDelTurno(): void {
    if (this.ventasSub) {
      this.ventasSub.unsubscribe();
    }

    this.isLoadingVentas = true;
    const start = new Date(this.fechaCaja);
    const end = new Date(this.fechaCaja);

    if (this.turno === 'mañana') {
      start.setHours(7, 0, 0, 0);
      end.setHours(14, 0, 0, 0);
    } else {
      start.setHours(15, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
    }

    this.ventasSub = this.firestoreService
      .getCollectionByDateRange<Pedido>('pedidos', 'fechaCreacion', start, end)
      .subscribe({
        next: (pedidos) => {
          let efectivo = 0;
          let debito = 0;
          let credito = 0;
          let transferencia = 0;

          pedidos.forEach((pedido) => {
            if (pedido.estado !== 'cancelado' && pedido.metodoPago !== 'por cobrar') {
              const total = pedido.total || 0;
              switch (pedido.metodoPago) {
                case 'efectivo':
                  efectivo += total;
                  break;
                case 'debito':
                  debito += total;
                  break;
                case 'credito':
                  credito += total;
                  break;
                case 'transferencia':
                  transferencia += total;
                  break;
                case 'mixto':
                  efectivo += pedido.pagoEfectivo ?? 0;
                  transferencia += pedido.pagoTransferencia ?? 0;
                  break;
              }
            }
          });

          this.ventasEfectivo = efectivo;
          this.ventasDebito = debito;
          this.ventasCredito = credito;
          this.ventasTransferencia = transferencia;
          this.isLoadingVentas = false;
        },
        error: (err) => {
          console.error('Error al cargar ventas del turno:', err);
          this.isLoadingVentas = false;
        }
      });
  }

  cargarHistorialCierres(): void {
    this.cierresSub = this.firestoreService
      .getCollection<CierreCaja>('cierres_caja')
      .subscribe({
        next: (cierres) => {
          this.cierresAnteriores = cierres
            .map((c) => ({
              ...c,
              fecha: this.getJsDate(c.fecha)
            }))
            .sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
        },
        error: (err) => {
          console.error('Error al cargar historial de cierres:', err);
        }
      });
  }

  copiarMontosDelSistema(): void {
    this.efectivoReal = this.ventasEfectivo;
    this.transferenciaReal = this.ventasTransferencia;
    this.debitoReal = this.ventasDebito;
    this.creditoReal = this.ventasCredito;
  }

  agregarGasto(): void {
    if (!this.gastoMonto || this.gastoMonto <= 0 || !this.gastoConcepto.trim()) {
      return;
    }

    const nuevoGasto: GastoCaja = {
      id: Date.now().toString(),
      metodo: this.gastoMetodo,
      monto: Number(this.gastoMonto),
      concepto: this.gastoConcepto.trim(),
      fecha: new Date()
    };

    this.gastos = [nuevoGasto, ...this.gastos];
    this.gastoMonto = null;
    this.gastoConcepto = '';
  }

  eliminarGasto(id: string): void {
    this.gastos = this.gastos.filter((g) => g.id !== id);
  }

  // Getters calculados
  get totalVentas(): number {
    return this.ventasEfectivo + this.ventasTransferencia + this.ventasDebito + this.ventasCredito;
  }

  get totalReal(): number {
    return (this.efectivoReal || 0) + (this.transferenciaReal || 0) + (this.debitoReal || 0) + (this.creditoReal || 0);
  }

  get totalGastosEfectivo(): number {
    return this.gastos
      .filter((g) => g.metodo === 'efectivo')
      .reduce((sum, g) => sum + g.monto, 0);
  }

  get totalGastosTransferencia(): number {
    return this.gastos
      .filter((g) => g.metodo === 'transferencia')
      .reduce((sum, g) => sum + g.monto, 0);
  }

  get totalGastos(): number {
    return this.totalGastosEfectivo + this.totalGastosTransferencia;
  }

  get efectivoEsperado(): number {
    return this.ventasEfectivo - this.totalGastosEfectivo;
  }

  get diferenciaEfectivo(): number {
    return (this.efectivoReal || 0) - this.efectivoEsperado;
  }

  get diferenciaTotal(): number {
    return this.totalReal - (this.totalVentas - this.totalGastos);
  }

  async realizarCierre(): Promise<void> {
    if (this.isSaving) return;

    const confirmed = await this.alertService.open({
      title: 'Confirmar Cierre de Caja',
      message: `¿Confirmas el cierre del turno ${this.turno.toUpperCase()} realizado por ${this.responsableNombre()}?`,
      type: 'warning'
    });

    if (!confirmed) return;

    this.isSaving = true;
    const user = this.currentUser();

    const cierre: Omit<CierreCaja, 'id'> = {
      fecha: new Date(),
      responsableId: user?.uid,
      responsable: this.responsableNombre(),
      turno: this.turno,
      cajaInicial: 0,
      ventasEfectivo: this.ventasEfectivo,
      ventasDebito: this.ventasDebito,
      ventasCredito: this.ventasCredito,
      ventasTransferencia: this.ventasTransferencia,
      totalVentas: this.totalVentas,
      movimientos: [],
      totalIngresosManuales: 0,
      totalEgresosManuales: this.totalGastos,
      efectivoEsperado: this.efectivoEsperado,
      efectivoReal: this.efectivoReal || 0,
      transferenciaReal: this.transferenciaReal || 0,
      debitoReal: this.debitoReal || 0,
      creditoReal: this.creditoReal || 0,
      diferencia: this.diferenciaEfectivo,
      gastos: this.gastos,
      totalGastosEfectivo: this.totalGastosEfectivo,
      totalGastosTransferencia: this.totalGastosTransferencia,
      efectivoDejado: this.efectivoDejado || 0,
      efectivoARetirar: Math.max(0, (this.efectivoReal || 0) - (this.efectivoDejado || 0)),
      observaciones: this.observaciones.trim(),
      estado: 'cerrado'
    };

    try {
      await this.firestoreService.addDocument('cierres_caja', cierre);
      this.isClosed = true;
      await this.alertService.open({
        title: 'Cierre Registrado',
        message: 'El cierre de caja se guardó correctamente.',
        type: 'success'
      });
    } catch (err) {
      console.error('Error al guardar el cierre de caja:', err);
      await this.alertService.open({
        title: 'Error',
        message: 'No se pudo guardar el cierre de caja. Intenta nuevamente.',
        type: 'error'
      });
    } finally {
      this.isSaving = false;
    }
  }

  nuevoCierre(): void {
    this.isClosed = false;
    this.currentStep = 1;
    this.efectivoReal = 0;
    this.transferenciaReal = 0;
    this.debitoReal = 0;
    this.creditoReal = 0;
    this.gastos = [];
    this.efectivoDejado = 0;
    this.observaciones = '';
    this.cargarVentasDelTurno();
  }

  getJsDate(dateInput: any): Date {
    if (!dateInput) return new Date();
    if (typeof dateInput.toDate === 'function') {
      return dateInput.toDate();
    } else if (dateInput instanceof Date) {
      return dateInput;
    } else if (dateInput.seconds) {
      return new Date(dateInput.seconds * 1000);
    } else {
      return new Date(dateInput);
    }
  }

  formatPrice(price: number | undefined | null): string {
    const num = Number(price) || 0;
    return `$${num.toLocaleString('es-AR')}`;
  }

  formatDate(dateInput: any): string {
    const d = this.getJsDate(dateInput);
    return d.toLocaleDateString('es-AR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
}
