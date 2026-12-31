<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class ProjectMainData extends Model {
    protected $table = 'project_main_data';
    protected $primaryKey = 'project_id';
    public $incrementing = false;
    protected $keyType = 'string';
    public $timestamps = false;
    protected $guarded = [];
}
