import {
  type Caller,
  type Command,
  CoreErrors,
  type Identified,
  type Trace,
} from 'dmg-core';
import type { Clock } from 'dmg-core/app';
import type { ExternalUserModuleDef } from '../platform/domain/user/contract';
import type { UsersClient } from './ask-in-parts';

type Operation = (typeof ExternalUserModuleDef)['useCases'][number];

/** Отказ быстрее этого никого не задерживает — паузы не стоит. */
const SLOW = 1000;
/** Сколько после медленного сбоя чтения не ждут сервис. */
export const PAUSE = 10_000;

/**
 * Пауза после сбоя (§ 5 договора): зависший сервис стоит одного ожидания, а не
 * трёх секунд на каждое чтение. Ставит её только медленный
 * `SERVICE_UNAVAILABLE`; любой ответ сервиса и быстрый отказ снимают. Сама
 * запросов не задерживает: спрашивать ли, решает подключение по `holds`.
 */
export class ServicePause<U extends Identified> implements UsersClient<U> {
  private since: number | undefined;
  /** Номер последнего ответа: запрос старше него о сервисе уже не говорит. */
  private answers = 0;

  constructor(
    private readonly service: UsersClient<U>,
    private readonly clock: Clock,
  ) {}

  /**
   * Чтению сейчас не идти к сервису. Срок вышел — ответ «идти» получает один:
   * пока он спрашивает, остальные ждут новый срок.
   */
  holds(): boolean {
    if (this.since === undefined) return false;
    const now = this.clock();
    const passed = now - this.since;
    // Меньше нуля — часы перевели назад: паузу это не продлевает.
    if (passed >= 0 && passed < PAUSE) return true;
    this.since = now;
    return false;
  }

  readonly dispatch: UsersClient<U>['dispatch'] = async <D extends Operation>(
    command: Command<D>,
    caller: Caller<U>,
    trace: Trace,
  ) => {
    const { answers } = this;
    const start = this.clock();
    const res = await this.service.dispatch(command, caller, trace);
    if (res.ok || res.error.code !== CoreErrors.SERVICE_UNAVAILABLE.code) {
      this.answers += 1;
      this.since = undefined;
    } else if (answers === this.answers) {
      const now = this.clock();
      this.since = now - start >= SLOW ? now : undefined;
    }
    return res;
  };
}
