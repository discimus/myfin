/**
 * Base class for errors that are safe to show to the user.
 * Technical details can be attached through the standard `cause` option.
 */
export class AppError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {}

export class UnsupportedFileError extends AppError {}

export class ParseError extends AppError {}
