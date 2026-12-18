import { clamp, roundHalfEven } from './decimal';
import type { Guid } from './ids';
import { now, type Instant } from './instant';

export const APP_SETTINGS_SINGLETON_ID: Guid = '00000000-0000-0000-0000-000000000001';

export type AppSettingsProps = {
  appSettingsId: Guid;
  storeName: string;
  storePhone: string;
  storeLink: string;
  appTitle: string;
  whatsAppMessageTemplate: string;
  shippingReadyMessageTemplate: string;
  welcomeMessageTemplate: string;
  thankYouMessageTemplate: string;
  deadlineMessageTemplate: string;
  printerType: string;
  labelWidthMm: number;
  labelHeightMm: number;
  debugEnabled: boolean;
  soundNotificationsDisabled: boolean;
  /** Price charged per refill (EUR). */
  refillPriceEur: number;
  /** Purchase cost of the source cylinder (EUR). */
  sourceCylinderCostEur: number;
  /** Gas in the source cylinder (kg). */
  sourceCylinderGasKg: number;
  /** Gas used per SodaStream refill (g). */
  consumerCylinderGasG: number;
  updatedAt: Instant;
};

export type AppSettingsUpdate = Pick<
  AppSettingsProps,
  | 'storeName'
  | 'storePhone'
  | 'storeLink'
  | 'appTitle'
  | 'whatsAppMessageTemplate'
  | 'shippingReadyMessageTemplate'
  | 'welcomeMessageTemplate'
  | 'thankYouMessageTemplate'
  | 'deadlineMessageTemplate'
  | 'printerType'
  | 'labelWidthMm'
  | 'labelHeightMm'
  | 'debugEnabled'
  | 'soundNotificationsDisabled'
>;

export class AppSettings {
  private constructor(private props: AppSettingsProps) {}

  static createDefault(): AppSettings {
    return new AppSettings({
      appSettingsId: APP_SETTINGS_SINGLETON_ID,
      storeName: 'Oficina da Cerveja',
      storePhone: '',
      storeLink: '',
      appTitle: '',
      whatsAppMessageTemplate:
        'Olá {name}! As suas {count} botija(s) de CO₂ estão prontas para recolha. Visite-nos quando puder!',
      shippingReadyMessageTemplate:
        'Olá {name}! As suas {count} botija(s) de CO₂ estão prontas e vamos enviar para a morada indicada. {link}',
      welcomeMessageTemplate:
        'Obrigado por confiar na Oficina da Cerveja! A sua botija está segura connosco. Visite a nossa loja: {link}',
      thankYouMessageTemplate:
        'Obrigado por utilizar o nosso serviço de enchimento. Obrigado, equipa da Oficina da Cerveja!',
      deadlineMessageTemplate:
        'Olá {name}! As suas {count} botija(s) de CO₂ já estão prontas e à sua espera há {days} dia(s). Venha buscá-las quando puder!',
      printerType: 'label',
      labelWidthMm: 50,
      labelHeightMm: 75,
      debugEnabled: false,
      soundNotificationsDisabled: false,
      refillPriceEur: 10,
      sourceCylinderCostEur: 90,
      sourceCylinderGasKg: 17,
      consumerCylinderGasG: 425,
      updatedAt: now(),
    });
  }

  static restore(props: AppSettingsProps): AppSettings {
    return new AppSettings({ ...props });
  }

  get snapshot(): Readonly<AppSettingsProps> {
    return this.props;
  }

  /** Estimated refills per source cylinder. */
  get fillsPerSourceCylinder(): number {
    return this.props.consumerCylinderGasG > 0
      ? roundHalfEven((this.props.sourceCylinderGasKg * 1000) / this.props.consumerCylinderGasG, 2)
      : 40;
  }

  /** Estimated gas cost per refill. */
  get gasCostPerFillEur(): number {
    const fills = this.fillsPerSourceCylinder;
    return fills > 0 ? roundHalfEven(this.props.sourceCylinderCostEur / fills, 4) : 0;
  }

  update(values: AppSettingsUpdate): void {
    this.props = { ...this.props, ...values, updatedAt: now() };
  }

  updateBusinessFinance(
    refillPriceEur: number,
    sourceCylinderCostEur: number,
    sourceCylinderGasKg: number,
    consumerCylinderGasG: number,
  ): void {
    this.props.refillPriceEur = clamp(refillPriceEur, 0.01, 9999);
    this.props.sourceCylinderCostEur = clamp(sourceCylinderCostEur, 0.01, 99999);
    this.props.sourceCylinderGasKg = clamp(sourceCylinderGasKg, 0.1, 1000);
    this.props.consumerCylinderGasG = clamp(consumerCylinderGasG, 1, 10000);
    this.props.updatedAt = now();
  }
}
