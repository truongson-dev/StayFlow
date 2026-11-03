import { describe, expect, it } from 'vitest';
import { processLaneKind, type ProcessMap } from '@repo/entities/process-map';
import { processPhaseName, processPhaseOf, processPhases, shortStepName } from './process-phase';

type Node = ProcessMap['nodes'][number];
const node = (id: string, type: string, name: string, x: number, y = 0, width = 100, height = 80): Node => ({
  id,
  type,
  name,
  eventDefinition: null,
  bounds: { x, y, width, height },
  labelBounds: null,
});
/** Steps one after another, in the order given. */
const line = (...steps: [type: string, name: string][]) => ({
  nodes: steps.map(([type, name], index) => node(`s${index + 1}`, type, name, index * 200)),
});
const read = (map: Pick<ProcessMap, 'nodes'>) =>
  processPhases(map).map((phase) => [phase.title.map((part) => part.key).join(' & '), phase.steps.length]);

describe('process phases', () => {
  it('reads the seeded check-in as four clusters, automatic steps joining the phase before them', () => {
    const checkIn = line(
      ['userTask', 'Phân loại luồng khách'],
      ['userTask', 'Truy cập PWA StayFlow dành cho khách đăng ký check-in'],
      ['userTask', 'Thực hiện khai báo thông tin cá nhân'],
      ['userTask', 'Thêm người đi cùng trên cùng máy'],
      ['userTask', 'Bấm “Tạo mã check-in” – hệ thống sinh mã QR định danh'],
      ['userTask', 'Xuất trình mã QR tại quầy lễ tân'],
      ['userTask', 'Dùng app StayFlow trên điện thoại quét mã QR, hoặc nhập mã trên Extension'],
      ['userTask', 'Đối sánh thông tin trên màn hình với giấy tờ thực tế của khách và thông tin đặt phòng'],
      ['userTask', 'Sửa thông tin khách trực tiếp trên Extension'],
      ['userTask', 'Kiểm tra trạng thái phòng trên hệ thống nội bộ của khách sạn và chọn phòng'],
      ['userTask', 'Gán các khách lưu trú vào phòng đã được chọn'],
      ['userTask', 'Xác nhận approve check-in trên Extension'],
      ['serviceTask', 'Kích hoạt trạng thái in-house cho khách và tạo mã truy cập hệ thống cho khách'],
      ['userTask', 'Cấp mã QR truy cập hệ thống StayFlow PWA cho khách lưu trú'],
    );
    expect(read(checkIn)).toEqual([
      ['Tiếp nhận', 7],
      ['Xác minh & Kiểm tra phòng', 3],
      ['Gán phòng & Xác nhận', 3],
      ['Bàn giao', 1],
    ]);
    expect(processPhases(checkIn).map((phase) => phase.number)).toEqual([1, 2, 3, 4]);
  });
  it('gathers the checkout payments in one cluster, a dispatching system step under dispatch and the key handed over with the closing', () => {
    const checkout = line(
      ['userTask', 'Lễ tân trả riêng một phòng trên Extension'],
      ['userTask', 'Khách yêu cầu checkout trên PWA APP'],
      ['serviceTask', 'Broadcast tới ban buồng phòng'],
      ['userTask', 'Lễ tân chỉ định người nhận nhiệm vụ hoặc tự xác nhận đã kiểm tra'],
      ['userTask', 'Tiến hành kiểm tra phòng, báo cáo và chọn nút hoàn thành'],
      ['userTask', 'Tổng hợp chi phí phát sinh'],
      ['userTask', 'In hóa đơn và xác nhận với khách'],
      ['userTask', 'Thu số dư còn lại của khách'],
      ['manualTask', 'Trả thẻ phòng / chìa khóa'],
      ['userTask', 'Hoàn tất checkout trên Extension'],
      ['serviceTask', 'Yêu cầu lập hóa đơn điện tử nháp'],
      ['serviceTask', 'Cập nhật trạng thái phòng thành "cần dọn"'],
    );
    expect(read(checkout)).toEqual([
      ['Tiếp nhận', 2],
      ['Phân công & Kiểm tra phòng', 3],
      ['Thanh toán', 3],
      ['Bàn giao & Hoàn tất', 4],
    ]);
  });
  it('orders alternatives at the same point by phase, the work before the guest closing it', () => {
    const service = {
      nodes: [
        node('guest', 'lane', 'Khách', 0, 0, 2000, 300),
        node('staff', 'lane', 'Buồng phòng', 0, 300, 2000, 300),
        node('ask', 'userTask', 'Khách bắt đầu nhập yêu cầu dịch vụ', 0, 100),
        node('route', 'serviceTask', 'Phân phối thông minh: chờ nhân viên nhận việc', 200, 400),
        node('rate', 'userTask', 'Khách nhận thông báo hoàn tất và đánh giá dịch vụ', 400, 100),
        node('serve', 'userTask', 'Nhân viên đến phòng dọn dẹp hoặc cấp đồ', 400, 400),
      ],
    };
    expect(read(service)).toEqual([
      ['Tiếp nhận & Phân công', 2],
      ['Thực hiện & Hoàn tất', 2],
    ]);
    expect(processPhaseOf(processPhases(service), 'serve')?.key).toBe('service');
  });
  it('names a step of no known kind after itself, pairs single steps and folds such phases when the line gets long', () => {
    expect(read(line(['userTask', 'Bước A'], ['userTask', 'Bước B'], ['userTask', 'Bước C']))).toEqual([
      ['Bước A & Bước B', 2],
      ['Bước C', 1],
    ]);
    const long = line(
      ...Array.from({ length: 9 }, (_, index) => ['userTask', `Bước ${index + 1}`] as [string, string]),
    );
    const phases = processPhases(long);
    expect(phases.map((phase) => phase.title.length)).toEqual([2, 2, 2, 1]);
    expect(phases.flatMap((phase) => phase.steps).map((step) => step.node.id)).toEqual(
      long.nodes.map((item) => item.id),
    );
  });
  it('names a cluster after its first phase as written and the ones it gathers in lower case', () => {
    const [first, second] = processPhases(line(['userTask', 'Bước A'], ['userTask', 'Bước B'], ['userTask', 'Bước C']));
    const message = (value: { key: string }) => value.key.toUpperCase();
    expect(first && processPhaseName(first, message, 'vi')).toBe('BƯỚC A & bước b');
    expect(second && processPhaseName(second, message, 'vi')).toBe('BƯỚC C');
  });

  it('cuts a long step name before the place, the tool or the person, without the actor or a filler verb', () => {
    expect(shortStepName('Thêm người đi cùng trên cùng máy')).toBe('Thêm người đi cùng');
    expect(shortStepName('Bấm “Tạo mã check-in” – hệ thống sinh mã QR định danh')).toBe('Tạo mã check-in');
    expect(shortStepName('Lễ tân nhận cảnh báo: chỉ định nhân viên cụ thể')).toBe('Nhận cảnh báo');
    expect(shortStepName('Dùng app StayFlow trên điện thoại quét mã QR')).toBe('Dùng app StayFlow');
    expect(shortStepName('Trả thẻ phòng / chìa khóa')).toBe('Trả thẻ phòng');
    // A filler verb stays before a bare noun, and a lone actor is not stripped to nothing.
    expect(shortStepName('Thực hiện công việc')).toBe('Thực hiện công việc');
    expect(shortStepName('Khách đến')).toBe('Khách đến');
    expect(shortStepName(null)).toBe('');
  });
  it('never ends a cut on half of a two-syllable word', () => {
    expect(shortStepName('Yêu cầu lập hóa đơn điện tử nháp', 6)).toBe('Yêu cầu lập hóa đơn');
    expect(shortStepName('Cấp mã QR truy cập hệ thống StayFlow PWA cho khách', 6)).toBe('Cấp mã QR truy cập');
    expect(shortStepName('Thực hiện khai báo thông tin cá nhân', 6)).toBe('Khai báo thông tin cá nhân');
  });
});

describe('process lanes', () => {
  it('reads who works a lane from its name', () => {
    expect(
      ['Khách lưu trú', 'Khách hàng', 'Lễ tân', 'Nhân viên buồng phòng', 'Bộ phận buồng phòng', null].map(
        processLaneKind,
      ),
    ).toEqual(['guest', 'guest', 'reception', 'housekeeping', 'housekeeping', null]);
  });
});
