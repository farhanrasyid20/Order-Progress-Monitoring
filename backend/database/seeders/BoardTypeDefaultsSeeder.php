<?php
namespace Database\Seeders;

use App\Models\BoardType;
use Illuminate\Database\Seeder;

class BoardTypeDefaultsSeeder extends Seeder {
    public function run(): void {
        foreach ([
            ['single-b', 'Single B', 'Single Wall', 'B'],
            ['single-c', 'Single C', 'Single Wall', 'C'],
            ['double-bc', 'Double BC', 'Double Wall', 'BC'],
            ['double-be', 'Double BE', 'Double Wall', 'BE'],
            ['duplex', 'Duplex', 'Duplex/Paperboard', ''],
        ] as [$id, $name, $category, $flute]) {
            BoardType::firstOrCreate(['id' => $id], ['name' => $name, 'category' => $category, 'flute_type' => $flute, 'status' => 'Active']);
        }
    }
}
