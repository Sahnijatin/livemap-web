// The examples on the page. Each one is SQL that PostgreSQL accepts as it stands.
export const EXAMPLES = [
  ['Online shop', `create table customers (
  id bigint primary key,
  name text not null,
  email text not null unique,
  created_at timestamptz default now()
);

create table addresses (
  id bigint primary key,
  customer_id bigint not null references customers(id),
  city text not null,
  postal_code text
);

create table categories (
  id bigint primary key,
  name text not null
);

create table products (
  id bigint primary key,
  category_id bigint references categories(id),
  name text not null,
  price numeric(10,2) not null,
  stock int not null default 0
);

create table orders (
  id bigint primary key,
  customer_id bigint not null references customers(id),
  address_id bigint references addresses(id),
  status text not null default 'new',
  placed_at timestamptz default now()
);

create table order_items (
  order_id bigint not null references orders(id),
  product_id bigint not null references products(id),
  quantity int not null,
  price numeric(10,2) not null,
  primary key (order_id, product_id)
);

create table payments (
  id bigint primary key,
  order_id bigint not null unique references orders(id),
  amount numeric(10,2) not null,
  paid_at timestamptz
);
`],
  ['App with teams', `create table users (
  id uuid primary key,
  email text not null unique,
  name text
);

create table teams (
  id uuid primary key,
  name text not null,
  owner_id uuid not null references users(id)
);

create table members (
  team_id uuid not null references teams(id),
  user_id uuid not null references users(id),
  role text not null default 'member',
  primary key (team_id, user_id)
);

create table subscriptions (
  id uuid primary key,
  team_id uuid not null unique references teams(id),
  plan text not null,
  renews_at timestamptz
);

create table projects (
  id uuid primary key,
  team_id uuid not null references teams(id),
  name text not null
);

create table tasks (
  id uuid primary key,
  project_id uuid not null references projects(id),
  assignee_id uuid references users(id),
  parent_id uuid references tasks(id),
  title text not null,
  done boolean default false
);

create table comments (
  id uuid primary key,
  task_id uuid not null references tasks(id),
  author_id uuid not null references users(id),
  body text not null
);
`],
  ['College', `create table departments (
  id int primary key,
  name varchar(80) not null
);

create table teachers (
  id int primary key,
  department_id int not null references departments(id),
  name varchar(80) not null
);

create table students (
  id int primary key,
  department_id int not null references departments(id),
  roll_no varchar(20) not null unique,
  name varchar(80) not null
);

create table courses (
  id int primary key,
  teacher_id int references teachers(id),
  title varchar(120) not null,
  credits int not null
);

create table enrolments (
  student_id int not null references students(id),
  course_id int not null references courses(id),
  grade varchar(2),
  primary key (student_id, course_id)
);
`],
  ['Hospital', `create table departments (
  id int primary key,
  name varchar(80) not null
);

create table doctors (
  id int primary key,
  department_id int not null references departments(id),
  name varchar(80) not null,
  speciality varchar(80)
);

create table patients (
  id int primary key,
  name varchar(80) not null,
  date_of_birth date,
  phone varchar(20)
);

create table appointments (
  id int primary key,
  patient_id int not null references patients(id),
  doctor_id int not null references doctors(id),
  starts_at timestamp not null
);

create table prescriptions (
  id int primary key,
  appointment_id int not null references appointments(id),
  notes text
);

create table medicines (
  id int primary key,
  name varchar(120) not null
);

create table prescription_items (
  prescription_id int not null references prescriptions(id),
  medicine_id int not null references medicines(id),
  dose varchar(40) not null,
  primary key (prescription_id, medicine_id)
);

create table bills (
  id int primary key,
  appointment_id int not null unique references appointments(id),
  amount numeric(10,2) not null,
  paid boolean default false
);
`],
];
