import { convertUpperCamel } from '/@/utils/str-util';

// -------------------------------- java 类型 --------------------------------
export const JavaTypeMap = new Map();
JavaTypeMap.set('bit', 'Boolean');
JavaTypeMap.set('bool', 'Boolean');
JavaTypeMap.set('int', 'Integer');
JavaTypeMap.set('int2', 'Integer');
JavaTypeMap.set('int4', 'Integer');
JavaTypeMap.set('tinyint', 'Integer');
JavaTypeMap.set('smallint', 'Integer');
JavaTypeMap.set('integer', 'Integer');
JavaTypeMap.set('year', 'Integer');
JavaTypeMap.set('bigint', 'Long');
JavaTypeMap.set('int8', 'Long');
JavaTypeMap.set('number', 'Long');
JavaTypeMap.set('float', 'BigDecimal');
JavaTypeMap.set('double', 'BigDecimal');
JavaTypeMap.set('decimal', 'BigDecimal');
JavaTypeMap.set('char', 'String');
JavaTypeMap.set('varchar', 'String');
JavaTypeMap.set('varchar2', 'String');
JavaTypeMap.set('nvarchar', 'String');
JavaTypeMap.set('nvarchar2', 'String');
JavaTypeMap.set('tinytext', 'String');
JavaTypeMap.set('text', 'String');
JavaTypeMap.set('longtext', 'String');
JavaTypeMap.set('blob', 'String');
JavaTypeMap.set('clob', 'String');
JavaTypeMap.set('date', 'LocalDate');
JavaTypeMap.set('datetime', 'LocalDateTime');
JavaTypeMap.set('datetime2', 'LocalDateTime');
JavaTypeMap.set('timestamp', 'LocalDateTime');
JavaTypeMap.set('timestamp without time zone', 'LocalDateTime');
export const JavaTypeList = [
  'Boolean', //

  'Integer', //

  'Long', //

  'Double', //

  'String', //

  'BigDecimal', //

  'LocalDate', //

  'LocalDateTime', //
];

export function getJavaType(dataType: string) {
  return JavaTypeMap.get(dataType);
}

// -------------------------------- js 类型 --------------------------------
export const JsTypeMap = new Map();
JsTypeMap.set('bit', 'Boolean');
JsTypeMap.set('bool', 'Boolean');
JsTypeMap.set('int', 'Number');
JsTypeMap.set('int2', 'Number');
JsTypeMap.set('int4', 'Number');
JsTypeMap.set('int8', 'Number');
JsTypeMap.set('number', 'Number');
JsTypeMap.set('tinyint', 'Number');
JsTypeMap.set('smallint', 'Number');
JsTypeMap.set('integer', 'Number');
JsTypeMap.set('year', 'Number');
JsTypeMap.set('bigint', 'Number');
JsTypeMap.set('float', 'Number');
JsTypeMap.set('double', 'Number');
JsTypeMap.set('decimal', 'Number');
JsTypeMap.set('char', 'String');
JsTypeMap.set('varchar', 'String');
JsTypeMap.set('varchar2', 'String');
JsTypeMap.set('nvarchar', 'String');
JsTypeMap.set('nvarchar2', 'String');
JsTypeMap.set('character', 'String');
JsTypeMap.set('tinytext', 'String');
JsTypeMap.set('text', 'String');
JsTypeMap.set('longtext', 'String');
JsTypeMap.set('blob', 'String');
JsTypeMap.set('clob', 'String');
JsTypeMap.set('date', 'Date');
JsTypeMap.set('datetime', 'Date');
JsTypeMap.set('datetime2', 'Date');
JsTypeMap.set('timestamp', 'Date');
JsTypeMap.set('timestamp without time zone', 'Date');
export const JsTypeList = [
  'Boolean', //

  'Number', //

  'String', //

  'Date', //
];

export function getJsType(dataType: string) {
  return JsTypeMap.get(dataType);
}

// -------------------------------- JSON 字段 --------------------------------
export const JSON_DATA_TYPE = 'json';

export const JSON_FIELD_SHAPE = {
  BASIC_ARRAY: 'BASIC_ARRAY',
  OBJECT: 'OBJECT',
  OBJECT_ARRAY: 'OBJECT_ARRAY',
} as const;

export const JSON_OBJECT_SOURCE = {
  GENERATED: 'GENERATED',
  REFERENCED: 'REFERENCED',
} as const;

export const JSON_SCALAR_TYPE_LIST = ['Boolean', 'Integer', 'Long', 'Double', 'BigDecimal', 'String', 'LocalDate', 'LocalDateTime'] as const;

export type JsonFieldShape = (typeof JSON_FIELD_SHAPE)[keyof typeof JSON_FIELD_SHAPE];
export type JsonObjectSource = (typeof JSON_OBJECT_SOURCE)[keyof typeof JSON_OBJECT_SOURCE];
export type JsonScalarType = (typeof JSON_SCALAR_TYPE_LIST)[number];

export interface JsonGeneratedProperty {
  fieldName: string;
  label: string;
  scalarType: JsonScalarType;
}

export interface JsonGeneratedType {
  typeName: string;
  properties: JsonGeneratedProperty[];
}

export interface JsonReferencedType {
  javaQualifiedName: string;
  typescriptTypeName: string;
  typescriptImportPath: string;
}

export interface JsonFieldConfig {
  shape: JsonFieldShape;
  scalarType?: JsonScalarType;
  objectSource?: JsonObjectSource;
  generatedType?: JsonGeneratedType;
  referencedType?: JsonReferencedType;
}

export interface JsonDerivedTypes {
  javaType: string;
  jsType: string;
}

export function isJsonDataType(dataType?: string) {
  return dataType?.toLowerCase() === JSON_DATA_TYPE;
}

function deriveScalarTypes(scalarType?: JsonScalarType): JsonDerivedTypes {
  if (!scalarType) {
    return { javaType: '', jsType: '' };
  }

  const jsTypeMap: Record<JsonScalarType, string> = {
    Boolean: 'boolean',
    Integer: 'number',
    Long: 'number | string',
    Double: 'number',
    BigDecimal: 'string',
    String: 'string',
    LocalDate: 'string',
    LocalDateTime: 'string',
  };
  return { javaType: scalarType, jsType: jsTypeMap[scalarType] };
}

function getReferencedJavaType(javaQualifiedName?: string) {
  const segments = javaQualifiedName?.split('.').filter(Boolean) ?? [];
  return segments[segments.length - 1] ?? '';
}

function toArrayJsType(jsType: string) {
  return jsType.includes('|') ? `(${jsType})[]` : `${jsType}[]`;
}

/**
 * 从 JSON 配置派生实体与前端字段类型。未完成配置时返回空字符串，避免生成不可编译的占位类型。
 */
export function deriveJsonFieldTypes(jsonConfig?: JsonFieldConfig | null): JsonDerivedTypes {
  if (!jsonConfig) {
    return { javaType: '', jsType: '' };
  }

  if (jsonConfig.shape === JSON_FIELD_SHAPE.BASIC_ARRAY) {
    const scalarTypes = deriveScalarTypes(jsonConfig.scalarType);
    if (!scalarTypes.javaType) {
      return scalarTypes;
    }
    return { javaType: `List<${scalarTypes.javaType}>`, jsType: toArrayJsType(scalarTypes.jsType) };
  }

  if (jsonConfig.shape !== JSON_FIELD_SHAPE.OBJECT && jsonConfig.shape !== JSON_FIELD_SHAPE.OBJECT_ARRAY) {
    return { javaType: '', jsType: '' };
  }

  const javaType =
    jsonConfig.objectSource === JSON_OBJECT_SOURCE.GENERATED
      ? jsonConfig.generatedType?.typeName?.trim() ?? ''
      : getReferencedJavaType(jsonConfig.referencedType?.javaQualifiedName);
  const jsType =
    jsonConfig.objectSource === JSON_OBJECT_SOURCE.GENERATED
      ? jsonConfig.generatedType?.typeName?.trim() ?? ''
      : jsonConfig.referencedType?.typescriptTypeName?.trim() ?? '';
  if (!javaType || !jsType) {
    return { javaType: '', jsType: '' };
  }

  return jsonConfig.shape === JSON_FIELD_SHAPE.OBJECT_ARRAY ? { javaType: `List<${javaType}>`, jsType: toArrayJsType(jsType) } : { javaType, jsType };
}

// -------------------------------- 前端组件 --------------------------------
export const FrontComponentMap = new Map();
FrontComponentMap.set('bit', 'BooleanSelect');
FrontComponentMap.set('bool', 'BooleanSelect');
FrontComponentMap.set('int', 'InputNumber');
FrontComponentMap.set('int2', 'InputNumber');
FrontComponentMap.set('int4', 'InputNumber');
FrontComponentMap.set('int8', 'InputNumber');
FrontComponentMap.set('number', 'InputNumber');
FrontComponentMap.set('tinyint', 'InputNumber');
FrontComponentMap.set('smallint', 'InputNumber');
FrontComponentMap.set('integer', 'InputNumber');
FrontComponentMap.set('year', 'Date');
FrontComponentMap.set('timestamp', 'Date');
FrontComponentMap.set('bigint', 'InputNumber');
FrontComponentMap.set('float', 'InputNumber');
FrontComponentMap.set('double', 'InputNumber');
FrontComponentMap.set('decimal', 'InputNumber');
FrontComponentMap.set('char', 'Input');
FrontComponentMap.set('varchar', 'Input');
FrontComponentMap.set('varchar2', 'Input');
FrontComponentMap.set('nvarchar', 'Input');
FrontComponentMap.set('nvarchar2', 'Input');
FrontComponentMap.set('character', 'Input');
FrontComponentMap.set('tinytext', 'Input');
FrontComponentMap.set('text', 'Textarea');
FrontComponentMap.set('longtext', 'Textarea');
FrontComponentMap.set('blob', 'FileUpload');
FrontComponentMap.set('clob', 'FileUpload');
FrontComponentMap.set('date', 'Date');
FrontComponentMap.set('datetime', 'DateTime');
FrontComponentMap.set('datetime2', 'DateTime');
FrontComponentMap.set('timestamp without time zone', 'DateTime');
export function getFrontComponent(dataType: string) {
  return FrontComponentMap.get(dataType);
}

// -------------------------------- 前端文件 --------------------------------
export const LANGUAGE_LIST = [
  'js', //

  'ts', //

  'java', //

  'sql', //
];

export const JS_FILE_LIST = [
  'js/list.vue', //

  'js/form.vue', //

  'js/api.js', //

  'js/const.js', //
];

export const TS_FILE_LIST = [
  'ts/list.vue', //

  'ts/form.vue', //

  'ts/api.ts', //

  'ts/model.ts', //

  'ts/const.ts', //
];

// -------------------------------- 后端文件 --------------------------------
export const JAVA_DOMAIN_FILE_LIST = [
  'Entity.java', //

  'AddDTO.java', //

  'UpdateDTO.java', //

  'QueryDTO.java', //

  'VO.java', //
];

export const JAVA_FILE_LIST = [
  'Controller.java', //

  'Service.java', //

  'ServiceImpl.java', //

  'Dao.java', //

  'Dao.xml', //
  ...JAVA_DOMAIN_FILE_LIST,
];

// -------------------------------- SQL 文件 --------------------------------
export const SQL_FILE_LIST = [
  'Menu.sql', //
];

// -------------------------------- 枚举enum --------------------------------
export function convertJavaEnumName(moduleName: string, columnName: string) {
  return moduleName + convertUpperCamel(columnName) + 'Enum';
}

/**
 * 检测是否有枚举
 */
export function checkExistEnum(comment: string) {
  if (!comment) {
    return false;
  }

  // 检测是否存在 [ ] 或者 【 】
  let leftBracketIndex = comment.indexOf('[');
  if (leftBracketIndex === -1) {
    leftBracketIndex = comment.indexOf('【');
  }
  const rightBracketIndex = comment.indexOf(']');
  if (rightBracketIndex === -1) {
    leftBracketIndex = comment.indexOf('】');
  }

  if (leftBracketIndex === -1 || rightBracketIndex === -1) {
    return false;
  }

  if (comment.indexOf(':') === -1) {
    return false;
  }

  return true;
}
