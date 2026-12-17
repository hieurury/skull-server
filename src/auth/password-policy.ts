import { BadRequestException } from '@nestjs/common';
export function checkPassword(value: unknown): asserts value is string {
  if (
    typeof value !== 'string' ||
    value.length < 10 ||
    Buffer.byteLength(value, 'utf8') > 72
  )
    throw new BadRequestException(
      'Mật khẩu cần ít nhất 10 ký tự và tối đa 72 byte.',
    );
}
